import { query, sparqlEscapeUri, update } from 'mu';

import { parseSparqlResults } from './query-util';

const GRAPH = 'http://mu.semte.ch/graphs/organizations/kanselarij';
const DECISIONMAKING_FLOW_FIELD_PREDICATE = 'https://data.vlaanderen.be/ns/besluitvorming#beleidsveld';
// relation is the same for for decisionmakingFlow and subcase, officially it does not exist on OSLO for subcase
const SUBCASE_FIELD_PREDICATE = 'https://data.vlaanderen.be/ns/besluitvorming#beleidsveld';

async function findDecisionMakingFlowForSubcase (subjectUri) {
  const queryString = `
PREFIX dossier: <https://data.vlaanderen.be/ns/dossier#>

SELECT DISTINCT ?decisionmakingFlow
WHERE {
    GRAPH ${sparqlEscapeUri(GRAPH)} {
        ${sparqlEscapeUri(subjectUri)} a dossier:Procedurestap .
        ?decisionmakingFlow dossier:doorloopt ${sparqlEscapeUri(subjectUri)}  .
    }
}
  `;
  const result = await query(queryString, { sudo: true });
  const parsedResults = parseSparqlResults(result);
  return parsedResults.length ? parsedResults[0].decisionmakingFlow : null;
}

async function findOutdatedDecisionMakingFlows () {
  const queryString = `
PREFIX dossier: <https://data.vlaanderen.be/ns/dossier#>
PREFIX besluitvorming: <https://data.vlaanderen.be/ns/besluitvorming#>

SELECT DISTINCT ?decisionmakingFlow
WHERE {
    GRAPH ${sparqlEscapeUri(GRAPH)} {
        ?decisionmakingFlow a besluitvorming:Besluitvormingsaangelegenheid .
        {
            ?decisionmakingFlow dossier:doorloopt ?subcase .
            ?subcase besluitvorming:beleidsveld ?field .
            FILTER NOT EXISTS { ?decisionmakingFlow besluitvorming:beleidsveld ?field }
        } UNION {
            ?decisionmakingFlow besluitvorming:beleidsveld ?field .
            FILTER NOT EXISTS {
                ?decisionmakingFlow dossier:doorloopt ?otherSubcase .
                ?otherSubcase besluitvorming:beleidsveld ?field .
            }
        }
    }
}
  `;
  const result = await query(queryString, { sudo: true });
  return parseSparqlResults(result).map((r) => r.decisionmakingFlow);
}

async function syncGovFieldsForDecisionMakingFlow (decisionmakingFlowUri) {
  // Delete all fields on decisionmakingFlow
  const deleteString = `
PREFIX besluitvorming: <https://data.vlaanderen.be/ns/besluitvorming#>
DELETE {
    GRAPH ${sparqlEscapeUri(GRAPH)} {
        ${sparqlEscapeUri(decisionmakingFlowUri)} ${sparqlEscapeUri(DECISIONMAKING_FLOW_FIELD_PREDICATE)} ?anyField .
    }
}
WHERE {
    GRAPH ${sparqlEscapeUri(GRAPH)} {
        ${sparqlEscapeUri(decisionmakingFlowUri)} a besluitvorming:Besluitvormingsaangelegenheid .
        ${sparqlEscapeUri(decisionmakingFlowUri)} ${sparqlEscapeUri(DECISIONMAKING_FLOW_FIELD_PREDICATE)} ?anyField .
    }
}
  `;

  // Insert all fields on decisionmakingFlow
  const insertString = `
PREFIX dossier: <https://data.vlaanderen.be/ns/dossier#>
PREFIX besluitvorming: <https://data.vlaanderen.be/ns/besluitvorming#>
INSERT {
    GRAPH ${sparqlEscapeUri(GRAPH)} {
        ${sparqlEscapeUri(decisionmakingFlowUri)} ${sparqlEscapeUri(DECISIONMAKING_FLOW_FIELD_PREDICATE)} ?field .
    }
}
WHERE {
    GRAPH ${sparqlEscapeUri(GRAPH)} {
        ${sparqlEscapeUri(decisionmakingFlowUri)} a besluitvorming:Besluitvormingsaangelegenheid ;
          dossier:doorloopt ?subcase .
        ?subcase ${sparqlEscapeUri(SUBCASE_FIELD_PREDICATE)} ?field .
    }
}
  `;

  await update(deleteString, { sudo: true });
  await update(insertString, { sudo: true });
}

async function syncOutdatedDecisionMakingFlows () {
  const decisionmakingFlowUris = await findOutdatedDecisionMakingFlows();
  console.log(`Found ${decisionmakingFlowUris.length} decisionmaking flows with gov-fields out of sync with their subcases`);
  for (const uri of decisionmakingFlowUris) {
    await syncGovFieldsForDecisionMakingFlow(uri);
  }
  return decisionmakingFlowUris.length;
}

export {
  findDecisionMakingFlowForSubcase,
  syncGovFieldsForDecisionMakingFlow,
  syncOutdatedDecisionMakingFlows,
}
