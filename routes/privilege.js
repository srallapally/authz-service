// routes/privilege.js
'use strict';

const express = require('express');
const authService = require('../lib/auth-service');
const userCache = require('../lib/user-cache');
const esClient = require('../lib/es-client');
const logger = require('../lib/logger');

const router = express.Router();

const VALID_ENTITY_TYPES = ['user', 'application', 'role', 'entitlement'];

/**
 * POST /privilege?_action=listPrivileges
 */
router.post('/', async (req, res, next) => {
    try {
        const action = req.query._action;
        if (action !== 'listPrivileges') {
            return res.status(400).json({ error: `Unsupported action: ${action}` });
        }

        const userAttrs = await resolveUserAttributes(req);
        const results = authService.listPrivileges(userAttrs);
        res.json({ results });
    } catch (err) {
        next(err);
    }
});

/**
 * GET /privilege/:entityType
 */
router.get('/:entityType', async (req, res, next) => {
    try {
        const { entityType } = req.params;
        if (!VALID_ENTITY_TYPES.includes(entityType)) {
            return res.status(400).json({ error: `Invalid entity type: ${entityType}` });
        }

        const userAttrs = await resolveUserAttributes(req);
        const permissions = authService.getPermissions(userAttrs, entityType);
        res.json({ permissions });
    } catch (err) {
        next(err);
    }
});

/**
 * GET /privilege/:entityType/:entityId
 */
router.get('/:entityType/:entityId', async (req, res, next) => {
    try {
        const { entityType, entityId } = req.params;
        if (!VALID_ENTITY_TYPES.includes(entityType)) {
            return res.status(400).json({ error: `Invalid entity type: ${entityType}` });
        }

        const userAttrs = await resolveUserAttributes(req);

        // Fetch entity instance from ES
        const entityIndex = authService.ENTITY_INDEX[entityType];
        const result = await esClient.search({
            index: entityIndex,
            body: {
                query: { term: { id: entityId } },
                size: 1,
            },
        });

        if (result.hits.hits.length === 0) {
            return res.status(404).json({ error: `Entity not found: ${entityType}/${entityId}` });
        }

        const entityInstance = result.hits.hits[0]._source;
        const permissions = authService.getPermissions(userAttrs, entityType, entityInstance);
        res.json({ permissions });
    } catch (err) {
        next(err);
    }
});

/**
 * Resolves enriched user attributes from req.user.
 * Returns 403 if user not found in enriched index.
 */
async function resolveUserAttributes(req) {
    const userId = req.user && req.user.id;
    if (!userId) {
        const err = new Error('No authenticated user');
        err.status = 401;
        throw err;
    }

    const attrs = await userCache.getUserAttributes(userId);
    if (!attrs) {
        const err = new Error(`User not found in enriched index: ${userId}`);
        err.status = 403;
        throw err;
    }

    return attrs;
}

module.exports = router;