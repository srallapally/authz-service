// middleware/auth-filter.js
'use strict';

const authService = require('../lib/auth-service');
const userCache = require('../lib/user-cache');

/**
 * Express middleware that resolves the authenticated user's auth filter
 * for a given entity type and attaches it to the request.
 *
 * Attaches:
 *   req.authFilter — ES query DSL fragment (inject into bool.filter)
 *   req.authIndex  — ES index to query against
 *
 * For user entity type: targets iga_enriched_user_latest.
 * For app/role/entitlement: targets the catalog index.
 *
 * Usage:
 *   router.get('/entitlements', authFilter('entitlement'), (req, res) => {
 *     const esQuery = {
 *       query: { bool: { must: [...], filter: [req.authFilter] } }
 *     };
 *     const result = await esClient.search({ index: req.authIndex, body: esQuery });
 *   });
 *
 * @param {string} entityType - "user" | "application" | "role" | "entitlement"
 * @returns {Function} Express middleware
 */
function authFilter(entityType) {
    return async (req, res, next) => {
        try {
            const userId = req.user && req.user.id;
            if (!userId) {
                return res.status(401).json({ error: 'No authenticated user' });
            }

            const userAttrs = await userCache.getUserAttributes(userId);
            if (!userAttrs) {
                return res.status(403).json({ error: `User not found: ${userId}` });
            }

            const { filter, index } = authService.getEntityFilter(userAttrs, entityType);
            req.authFilter = filter;
            req.authIndex = index;
            next();
        } catch (err) {
            next(err);
        }
    };
}

module.exports = authFilter;