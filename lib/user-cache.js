// lib/user-cache.js
'use strict';

const { LRUCache } = require('lru-cache');
const esClient = require('./es-client');
const config = require('../config');
const logger = require('./logger');

const USER_INDEX = config.es.indexName('iga_enriched_user_latest');

const cache = new LRUCache({
    max: config.userCache.maxEntries,
    ttl: config.userCache.ttlMs,
});

/**
 * Returns the enriched user attributes for the given user ID.
 * Serves from cache if available; fetches from ES on miss.
 *
 * @param {string} userId
 * @returns {object|null} Enriched user attributes, or null if not found
 */
async function getUserAttributes(userId) {
    const cached = cache.get(userId);
    if (cached) {
        return cached;
    }

    const result = await esClient.search({
        index: USER_INDEX,
        body: {
            query: { term: { id: userId } },
            size: 1,
        },
    });

    if (result.hits.hits.length === 0) {
        logger.warn(`User not found in enriched index: ${userId}`);
        return null;
    }

    const attrs = result.hits.hits[0]._source;
    cache.set(userId, attrs);
    return attrs;
}

/**
 * Clears the cache. Useful for testing.
 */
function clear() {
    cache.clear();
}

module.exports = { getUserAttributes, clear };