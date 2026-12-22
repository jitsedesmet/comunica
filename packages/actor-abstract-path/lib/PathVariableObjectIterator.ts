import type { MediatorQueryOperation } from '@comunica/bus-query-operation';
import type { IActionContext } from '@comunica/types';
import type { Algebra, AlgebraFactory } from '@comunica/utils-algebra';
import { getSafeBindings } from '@comunica/utils-query-operation';
import type * as RDF from '@rdfjs/types';
import type { AsyncIterator } from 'asynciterator';
import { BufferedIterator } from 'asynciterator';
import { termToString } from 'rdf-string';

/**
 * An iterator that implements the multi-length property path operation (* and +)
 * for a fixed subject and predicate, and a variable object.
 */
export class PathVariableObjectIterator extends BufferedIterator<RDF.Term> {
  private readonly termHashes: Map<string, RDF.Term> = new Map();
  private readonly runningOperations: AsyncIterator<RDF.Term>[] = [];
  private readonly pendingOperations: { variable: RDF.Variable; operation: Algebra.Path }[] = [];
  private started = false;
  private refillAfterRead = false;

  public constructor(
    private readonly algebraFactory: AlgebraFactory,
    private readonly subject: RDF.Term,
    private readonly predicate: Algebra.Operation,
    private readonly graph: RDF.Term,
    private readonly context: IActionContext,
    private readonly mediatorQueryOperation: MediatorQueryOperation,
    emitFirstSubject: boolean,
    private readonly maxRunningOperations = 16,
  ) {
    super({ autoStart: false });

    // Push the subject as starting point
    this._push(this.subject, emitFirstSubject);
  }

  public override getProperty<P>(propertyName: string, callback?: (value: P) => void): P | undefined {
    // Kickstart iterator when metadata is requested
    if (!this.started && propertyName === 'metadata') {
      this.startNextOperation()
        .catch(error => this.emit('error', error));
    }
    return super.getProperty(propertyName, callback);
  }

  protected override _end(destroy?: boolean): void {
    // Close all running iterators
    for (const it of this.runningOperations) {
      it.destroy();
    }

    super._end(destroy);
  }

  protected override _push(item: RDF.Term, pushAsResult = true): boolean {
    let termString;
    if (pushAsResult) {
      // Don't push if this subject was already found
      termString = termToString(item);
      if (this.termHashes.has(termString)) {
        return false;
      }
    }

    // Add a pending path operation for this item
    const variable = this.algebraFactory.dataFactory.variable!('b');
    this.pendingOperations.push({
      variable,
      operation: this.algebraFactory.createPath(item, this.predicate, variable, this.graph),
    });

    // Otherwise, push the subject
    if (termString) {
      this.termHashes.set(termString, item);
      super._push(item);
    }
    return true;
  }

  /**
   * Refills the buffer, or postpones this until the pending read is done.
   */
  protected override _fillBufferAsync(): void {
    if (this._reading) {
      this.refillAfterRead = true;
    } else if (!this.closed) {
      // Refilling locks reading, and a closed iterator never ends if its last item is read during that lock
      super._fillBufferAsync();
    }
  }

  /**
   * Starts evaluating the last pending operation.
   * @return A promise that resolves once the operation is running.
   */
  protected async startNextOperation(): Promise<void> {
    this.started = true;

    const pendingOperation = this.pendingOperations.pop()!;
    const results = getSafeBindings(
      await this.mediatorQueryOperation.mediate({ operation: pendingOperation.operation, context: this.context }),
    );
    const runningOperation = results.bindingsStream.map<RDF.Term>(
      bindings => <RDF.Term> bindings.get(pendingOperation.variable),
    );

    this.runningOperations.push(runningOperation);
    runningOperation.on('error', error => this.destroy(error));
    runningOperation.on('readable', () => this.onOperationStateChange());
    runningOperation.on('end', () => {
      this.runningOperations.splice(this.runningOperations.indexOf(runningOperation), 1);
      this.onOperationStateChange();
    });

    if (!this.getProperty('metadata')) {
      this.setProperty('metadata', results.metadata);
    }
  }

  /**
   * Handles a running operation that became readable or ended.
   */
  protected onOperationStateChange(): void {
    // Remain lazy if only the metadata was requested so far
    if (this._sourceStarted) {
      this._fillBufferAsync();
    }
    this.readable = true;
  }

  protected override _read(count: number, done: () => void): void {
    this.refillAfterRead = false;
    // eslint-disable-next-line ts/no-this-alias
    const self = this;
    (async function() {
      // Open as many operations as possible
      while (self.runningOperations.length < self.maxRunningOperations) {
        if (self.pendingOperations.length === 0) {
          break;
        }
        await self.startNextOperation();
      }

      // Try to read `count` items (based on UnionIterator)
      let lastCount = 0;
      let item: RDF.Term | null;
      let pushSucceeded = true;
      // eslint-disable-next-line no-cond-assign
      while (!pushSucceeded || lastCount !== (lastCount = count)) {
        pushSucceeded = true;
        // Prioritize the operations that have been added first
        for (let i = 0; i < self.runningOperations.length && count > 0; i++) {
          // eslint-disable-next-line no-cond-assign
          if ((item = self.runningOperations[i].read()) !== null) {
            if (self._push(item)) {
              count--;
            } else {
              pushSucceeded = false;
            }
          }
        }
      }

      // Close if everything has been read
      self.closeIfNeeded();
    })().then(() => {
      done();
      // Re-read if a running operation became readable or ended after we checked it
      if (self.refillAfterRead) {
        self._fillBufferAsync();
      }
    }, error => this.destroy(error));
  }

  protected closeIfNeeded(): void {
    if (this.runningOperations.length === 0 && this.pendingOperations.length === 0) {
      this.close();
    }
  }
}
