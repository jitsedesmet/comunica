# Comunica Analyze Query Operation Context Preprocess Actor

[![npm version](https://badge.fury.io/js/%40comunica%2Factor-context-preprocess-analyze-query-operation.svg)](https://www.npmjs.com/package/@comunica/actor-context-preprocess-analyze-query-operation)

A [Context Preprocess](https://github.com/comunica/comunica/tree/master/packages/bus-context-preprocess) actor
that lets actors analyze the operations of a query through its context,
via the [Analyze Query Operation bus](https://github.com/comunica/comunica/tree/master/packages/bus-analyze-query-operation),
with a cache shared among all operations of the query.
Query operation actors then mark the variables that the analysis finds certainly bound as such in their metadata.

This module is part of the [Comunica framework](https://github.com/comunica/comunica),
and should only be used by [developers that want to build their own query engine](https://comunica.dev/docs/modify/).

[Click here if you just want to query with Comunica](https://comunica.dev/docs/query/).

## Install

```bash
$ yarn add @comunica/actor-context-preprocess-analyze-query-operation
```

## Configure

After installing, this package can be added to your engine's configuration as follows:
```text
{
  "@context": [
    ...
    "https://linkedsoftwaredependencies.org/bundles/npm/@comunica/actor-context-preprocess-analyze-query-operation/^5.0.0/components/context.jsonld"
  ],
  "actors": [
    ...
    {
      "@id": "urn:comunica:default:context-preprocess/actors#analyze-query-operation",
      "@type": "ActorContextPreprocessAnalyzeQueryOperation",
      "mediatorAnalyzeQueryOperation": { "@id": "urn:comunica:default:analyze-query-operation/mediators#main" }
    }
  ]
}
```

### Config Parameters

* `mediatorAnalyzeQueryOperation`: A mediator over the [Analyze Query Operation bus](https://github.com/comunica/comunica/tree/master/packages/bus-analyze-query-operation).
