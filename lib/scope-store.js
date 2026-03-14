// lib/scope-store.js
'use strict';

const esClient = require('./es-client');
const config = require('../config');
const logger = require('./logger');

const SCOPE_INDEX = config.es.indexName('governance_scope');

let scopes = [];
let refreshTimer = null;
let initialized = false;

/**
 * Loads all active scopes from Elasticsearch into memory.
 */
async function loadScopes() {
    try {
        const result = await esClient.search({
            index: SCOPE_INDEX,
            body: {
                query: { term: { 'status.keyword': 'active' } },
                size: 10000,
            },
        });

        const newScopes = result.hits.hits.map(hit => hit._source);
        scopes = newScopes;
        initialized = true;
        logger.info(`Scope store loaded ${scopes.length} active scopes`);
    } catch (err) {
        if (!initialized) {
            throw new Error(`Scope store failed to initialize: ${err.message}`);
        }
        // On refresh failure after initialization: retain existing scopes
        logger.error(`Scope store refresh failed, retaining ${scopes.length} cached scopes: ${err.message}`);
    }
}

/**
 * Starts the scope store: loads scopes and begins periodic refresh.
 */
async function start() {
    await loadScopes();
    const interval = config.scopeStore.refreshIntervalMs;
    refreshTimer = setInterval(loadScopes, interval);
    // Unref so it doesn't prevent process exit
    refreshTimer.unref();
    logger.info(`Scope store refresh every ${interval}ms`);
}

/**
 * Stops the periodic refresh.
 */
function stop() {
    if (refreshTimer) {
        clearInterval(refreshTimer);
        refreshTimer = null;
    }
}

/**
 * Returns the current in-memory scopes array. Read-only contract.
 */
function getScopes() {
    return scopes;
}

module.exports = { start, stop, getScopes };