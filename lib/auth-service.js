// lib/auth-service.js
'use strict';

const scopeStore = require('./scope-store');
const conditionEvaluator = require('./condition-evaluator');
const predicateCompiler = require('./predicate-compiler');
const config = require('../config');

const ENTITY_TYPES = ['user', 'application', 'role', 'entitlement'];

/**
 * Entity type → ES index mapping for direct entity queries.
 * Used for capability #2 (instance-level permission checks).
 */
const ENTITY_INDEX = {
    user: config.es.indexName('iga_enriched_user_latest'),
    application: config.es.indexName('openidm_managed_application_latest'),
    role: config.es.indexName('openidm_managed_role_latest'),
    entitlement: config.es.indexName('openidm_managed_assignment_latest'),
};

const CATALOG_INDEX = config.es.indexName('iga_index_catalog');

/**
 * Returns scopes whose source condition matches the given user attributes.
 *
 * @param {object} userAttributes - Enriched user attribute bag
 * @returns {Array} Matched scopes
 */
function getMatchedScopes(userAttributes) {
    const scopes = scopeStore.getScopes();
    const matched = [];

    for (const scope of scopes) {
        const sourceFilter = scope.sourceCondition && scope.sourceCondition.user
            ? scope.sourceCondition.user.filter
            : {};

        if (conditionEvaluator.evaluate(sourceFilter, userAttributes, 'user')) {
            matched.push(scope);
        }
    }

    return matched;
}

/**
 * Returns the union of permissions from all scopes that match the user
 * and the given entity type, optionally narrowed to a specific entity instance.
 *
 * @param {object} userAttributes       - Enriched user attribute bag
 * @param {string} entityType           - "user" | "application" | "role" | "entitlement"
 * @param {object} [entityInstance]      - Entity instance attributes (for instance-level check)
 * @returns {object} Merged permissions object
 */
function getPermissions(userAttributes, entityType, entityInstance) {
    const matched = getMatchedScopes(userAttributes);
    const permissions = {};

    for (const scope of matched) {
        const targetCondition = scope.targetCondition && scope.targetCondition[entityType];
        if (!targetCondition) continue;

        // If entity instance provided, evaluate target condition against it
        if (entityInstance) {
            const targetFilter = targetCondition.filter || {};
            const prefix = predicateCompiler.CATALOG_ENTITY_TYPES.has(entityType)
                ? `catalog.${entityType}`
                : entityType;
            if (!conditionEvaluator.evaluate(targetFilter, entityInstance, prefix)) {
                continue;
            }
        }

        // Union permissions (OR merge)
        if (scope.permissions) {
            for (const [key, value] of Object.entries(scope.permissions)) {
                if (value === true) {
                    permissions[key] = true;
                }
            }
        }
    }

    return permissions;
}

/**
 * Returns an ES query DSL fragment for filtering entities visible to the user,
 * along with the target index to query against.
 *
 * For user entity type: compiles against iga_enriched_user_latest.
 * For app/role/entitlement: compiles against the catalog index with type discriminator.
 *
 * @param {object} userAttributes - Enriched user attribute bag
 * @param {string} entityType     - "user" | "application" | "role" | "entitlement"
 * @returns {{ filter: object, index: string }} ES query DSL fragment and target index
 */
function getEntityFilter(userAttributes, entityType) {
    const matched = getMatchedScopes(userAttributes);
    const isCatalog = predicateCompiler.CATALOG_ENTITY_TYPES.has(entityType);
    const clauses = [];

    for (const scope of matched) {
        const targetCondition = scope.targetCondition && scope.targetCondition[entityType];
        if (!targetCondition) continue;

        const targetFilter = targetCondition.filter || {};
        const compiled = predicateCompiler.compile(targetFilter, entityType, { catalog: isCatalog });

        if (isCatalog) {
            clauses.push(predicateCompiler.wrapWithItemType(compiled, entityType));
        } else {
            clauses.push(compiled);
        }
    }

    if (clauses.length === 0) {
        return {
            filter: { match_none: {} },
            index: isCatalog ? CATALOG_INDEX : ENTITY_INDEX[entityType],
        };
    }

    return {
        filter: {
            bool: {
                should: clauses,
                minimum_should_match: 1,
            },
        },
        index: isCatalog ? CATALOG_INDEX : ENTITY_INDEX[entityType],
    };
}

/**
 * Returns the aggregated permissions the user has across all entity types.
 * Evaluates source conditions once, then partitions by entity type.
 *
 * @param {object} userAttributes - Enriched user attribute bag
 * @returns {Array} Array of { entityType, permissions } for types with at least one permission
 */
function listPrivileges(userAttributes) {
    const matched = getMatchedScopes(userAttributes);
    const results = [];

    for (const entityType of ENTITY_TYPES) {
        const permissions = {};

        for (const scope of matched) {
            const targetCondition = scope.targetCondition && scope.targetCondition[entityType];
            if (!targetCondition) continue;

            if (scope.permissions) {
                for (const [key, value] of Object.entries(scope.permissions)) {
                    if (value === true) {
                        permissions[key] = true;
                    }
                }
            }
        }

        if (Object.keys(permissions).length > 0) {
            results.push({ entityType, permissions });
        }
    }

    return results;
}

module.exports = {
    getPermissions,
    getEntityFilter,
    listPrivileges,
    getMatchedScopes,
    ENTITY_INDEX,
    CATALOG_INDEX,
};