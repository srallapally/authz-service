// config/index.js
'use strict';

const config = {
    es: {
        host: process.env.ES_HOST || 'http://localhost:9200',
        apiKey: process.env.ES_API_KEY || '',
        indexPrefix: process.env.ES_INDEX_PREFIX || '',
    },

    scopeStore: {
        refreshIntervalMs: parseInt(process.env.SCOPE_REFRESH_INTERVAL_MS, 10) || 10000,
    },

    userCache: {
        ttlMs: parseInt(process.env.USER_CACHE_TTL_MS, 10) || 30000,
        maxEntries: parseInt(process.env.USER_CACHE_MAX_ENTRIES, 10) || 1000,
    },

    server: {
        port: parseInt(process.env.PORT, 10) || 3000,
        logLevel: process.env.LOG_LEVEL || 'info',
    },
};

/**
 * Returns the full ES index name, prepending the tenant prefix if configured.
 */
config.es.indexName = function indexName(base) {
    return config.es.indexPrefix ? `${config.es.indexPrefix}_${base}` : base;
};

module.exports = config;