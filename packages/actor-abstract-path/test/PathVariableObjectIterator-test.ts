import type { MediatorQueryOperation } from '@comunica/bus-query-operation';
import { ActionContext } from '@comunica/core';
import type { BindingsStream } from '@comunica/types';
import { AlgebraFactory } from '@comunica/utils-algebra';
import { BindingsFactory } from '@comunica/utils-bindings-factory';
import type * as RDF from '@rdfjs/types';
import arrayifyStream from 'arrayify-stream';
import { ArrayIterator, BufferedIterator } from 'asynciterator';
import { DataFactory } from 'rdf-data-factory';
import { PathVariableObjectIterator } from '../lib';

const DF = new DataFactory();
const AF = new AlgebraFactory();
const BF = new BindingsFactory(DF);

// Iterators postpone some of their tasks to a next macrotask
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) {
    await new Promise(setImmediate);
  }
}

describe('PathVariableObjectIterator', () => {
  let createdBindingsStreams: BindingsStream[];
  let mediatorQueryOperation: MediatorQueryOperation;
  let iterator: PathVariableObjectIterator;

  beforeEach(() => {
    createdBindingsStreams = [];
    mediatorQueryOperation = <any> {
      mediate: jest.fn(() => {
        const bindingsStream = new BufferedIterator<RDF.Bindings>({ autoStart: false });
        jest.spyOn(bindingsStream, 'destroy');
        createdBindingsStreams.push(bindingsStream);
        return { type: 'bindings', bindingsStream };
      }),
    };
    iterator = new PathVariableObjectIterator(
      AF,
      DF.namedNode('ex:s'),
      AF.createLink(DF.namedNode('ex:p')),
      DF.namedNode('ex:g'),
      new ActionContext(),
      mediatorQueryOperation,
      true,
    );
  });

  it('destroys the iterator when an error occurs during mediation', async() => {
    mediatorQueryOperation.mediate = () => Promise
      .reject(new Error('mediatorQueryOperation rejection in PathVariableObjectIterator'));

    iterator.on('data', () => {
      // Do nothing
    });

    await expect(new Promise((resolve, reject) => {
      iterator.on('end', resolve);
      iterator.on('error', (e) => {
        iterator.close();
        iterator.destroy();
        reject(e);
      });
    })).rejects.toThrow('mediatorQueryOperation rejection in PathVariableObjectIterator');
  });

  it('destroys the iterator when an error occurs during a running operation', async() => {
    mediatorQueryOperation.mediate = <any> (async() => {
      const bindingsStream = new BufferedIterator<RDF.Bindings>({ autoStart: false });
      (<any> bindingsStream)._read = () => {
        bindingsStream.emit('error', new Error('stream error in PathVariableObjectIterator'));
      };
      return { type: 'bindings', bindingsStream };
    });

    iterator.on('data', () => {
      // Do nothing
    });

    await expect(new Promise((resolve, reject) => {
      iterator.on('end', resolve);
      iterator.on('error', reject);
    })).rejects.toThrow('stream error in PathVariableObjectIterator');
  });

  it('destroys runningOperations when closed', async() => {
    iterator.read();
    await new Promise(setImmediate);
    iterator.read();
    await new Promise(setImmediate);

    iterator.close();
    await new Promise(setImmediate);

    expect(createdBindingsStreams).toHaveLength(1);
    expect(createdBindingsStreams[0].destroy).toHaveBeenCalledTimes(1);
  });

  it('removes duplicates', async() => {
    mediatorQueryOperation.mediate = <any> (async() => {
      const bindingsStream = new ArrayIterator<RDF.Bindings>([
        BF.fromRecord({ b: DF.namedNode('ex:a') }),
        BF.fromRecord({ b: DF.namedNode('ex:a') }),
        BF.fromRecord({ b: DF.namedNode('ex:b') }),
      ], { autoStart: false });
      return { type: 'bindings', bindingsStream };
    });

    await expect(arrayifyStream(iterator)).resolves.toEqual([
      DF.namedNode('ex:s'),
      DF.namedNode('ex:a'),
      DF.namedNode('ex:b'),
    ]);
  });

  it('kickstarts the iterator when requesting metadata', async() => {
    mediatorQueryOperation.mediate = <any> (async() => {
      const bindingsStream = new ArrayIterator<RDF.Bindings>([
        BF.fromRecord({ b: DF.namedNode('ex:a') }),
        BF.fromRecord({ b: DF.namedNode('ex:a') }),
        BF.fromRecord({ b: DF.namedNode('ex:b') }),
      ], { autoStart: false });
      return { type: 'bindings', bindingsStream, metadata: 'META' };
    });

    const metadata = await new Promise((resolve, reject) => {
      iterator.getProperty('metadata', resolve);
      iterator.on('error', reject);
    });

    expect(metadata).toBe('META');
  });

  it('kickstarts the iterator when requesting metadata that errors', async() => {
    mediatorQueryOperation.mediate = () => Promise
      .reject(new Error('mediatorQueryOperation rejection in PathVariableObjectIterator'));

    await expect(new Promise((resolve, reject) => {
      iterator.getProperty('metadata', resolve);
      iterator.on('error', reject);
    })).rejects.toThrow('mediatorQueryOperation rejection in PathVariableObjectIterator');
  });

  it('handles immediately ending mediation results', async() => {
    mediatorQueryOperation.mediate = <any> (() => {
      const bindingsStream = new ArrayIterator<RDF.Bindings>([], { autoStart: false });
      createdBindingsStreams.push(bindingsStream);
      return { type: 'bindings', bindingsStream };
    });

    await expect(iterator.toArray()).resolves.toEqual([ DF.namedNode('ex:s') ]);
  });

  it('ends when a running operation ends while reading', async() => {
    // End the running operation after _read has checked it, but before _read completes
    const read = (<any> iterator)._read.bind(iterator);
    (<any> iterator)._read = (count: number, done: () => void) => read(count, () => {
      for (const runningOperation of (<any> iterator).runningOperations) {
        runningOperation._end();
      }
      done();
    });

    // Read explicitly, without a consumer that reacts to readable events
    await settle();
    expect(iterator.read()).toEqual(DF.namedNode('ex:s'));
    await settle();

    expect(iterator.done).toBe(true);
  });

  it('ends when an operation started for metadata ends without a consumer that reacts to readable events', async() => {
    await new Promise(resolve => iterator.getProperty('metadata', resolve));
    await settle();
    expect(iterator.read()).toEqual(DF.namedNode('ex:s'));
    await settle();

    createdBindingsStreams[0].close();
    await settle();

    expect(iterator.done).toBe(true);
  });

  it('does not evaluate further operations when only metadata is requested', async() => {
    jest.spyOn(mediatorQueryOperation, 'mediate').mockImplementation(async() => <any> {
      type: 'bindings',
      bindingsStream: new ArrayIterator<RDF.Bindings>([
        BF.fromRecord({ b: DF.namedNode('ex:a') }),
      ], { autoStart: false }),
    });

    iterator.getProperty('metadata');
    await settle();

    expect(mediatorQueryOperation.mediate).toHaveBeenCalledTimes(1);
  });

  it('ends when its last item is read right after the read that closed it', async() => {
    const operationResults = [[ BF.fromRecord({ b: DF.namedNode('ex:a') }) ], []];
    mediatorQueryOperation.mediate = <any> (async() => ({
      type: 'bindings',
      bindingsStream: new ArrayIterator<RDF.Bindings>(operationResults.shift(), { autoStart: false }),
    }));
    const read = (<any> iterator)._read.bind(iterator);
    (<any> iterator)._read = (count: number, done: () => void) => read(count, () => {
      done();
      queueMicrotask(() => iterator.closed && iterator.read());
    });

    await settle();
    expect(iterator.read()).toEqual(DF.namedNode('ex:s'));
    await settle();

    expect(iterator.done).toBe(true);
  });

  it('ends when its last item is read while a running operation changes state after closing', async() => {
    await settle();
    iterator.read();
    await settle();
    (<any> createdBindingsStreams[0])._push(BF.fromRecord({ b: DF.namedNode('ex:a') }));
    await settle();

    iterator.close();
    (<any> iterator).runningOperations[0].emit('readable');
    expect(iterator.read()).toEqual(DF.namedNode('ex:a'));
    await settle();

    expect(iterator.done).toBe(true);
  });
});
