// lib/predicate-compiler.js
'use strict';

/**
 * Fields where the ES mapping uses `"analyzer": "keyword"` directly,
 * so no `.keyword` subfield is needed.
 */
const KEYWORD_ANALYZER_FIELDS = new Set(['id']);

/**
 * Catalog item type discriminator values per entity type.
 */
const CATALOG_ITEM_TYPES = {
    application: 'accountGrant',
    role: 'roleMembership',
    entitlement: 'entitlementGrant',
};

/**
 * Entity types that query against the catalog index.
 */
const CATALOG_ENTITY_TYPES = new Set(Object.keys(CATALOG_ITEM_TYPES));

// --- Field resolution ---

/**
 * Resolves a scope filter field path to an ES field path for the user index.
 *
 * Strips the "user." prefix and appends ".keyword" for string fields.
 *
 * @param {string} fieldPath - e.g., "user.userName"
 * @param {*} literal        - The literal value (used to detect type)
 * @returns {string} ES field path
 */
function toUserEsField(fieldPath, literal) {
    let field = fieldPath;
    if (field.startsWith('user.')) {
        field = field.slice(5);
    }
    return appendKeywordIfNeeded(field, literal);
}

/**
 * Resolves a scope filter field path to an ES field path for the catalog index.
 *
 * Handles three patterns:
 *   catalog.<entityType>.glossary.<fieldName>  → glossary.idx./<entityType>.<fieldName>
 *   catalog.<entityType>.<fieldPath>           → <entityType>.<fieldPath>
 *   catalog.item.type                          → type
 *
 * @param {string} fieldPath  - e.g., "catalog.entitlement.glossary.RiskLevel"
 * @param {string} entityType - e.g., "entitlement"
 * @param {*} literal         - The literal value (used to detect type)
 * @returns {string} ES field path
 */
function toCatalogEsField(fieldPath, entityType, literal) {
    let field = fieldPath;

    // Strip "catalog." prefix
    if (field.startsWith('catalog.')) {
        field = field.slice(8);
    }

    // Handle "item.type" → "type"
    if (field === 'item.type') {
        return 'type.keyword';
    }

    // Strip entity type prefix: "entitlement.glossary.RiskLevel" → "glossary.RiskLevel"
    const entityPrefix = entityType + '.';
    if (field.startsWith(entityPrefix)) {
        field = field.slice(entityPrefix.length);
    }

    // Resolve glossary fields: "glossary.RiskLevel" → "glossary.idx./entitlement.RiskLevel"
    if (field.startsWith('glossary.')) {
        const glossaryField = field.slice(9); // strip "glossary."
        const resolved = `glossary.idx./${entityType}.${glossaryField}`;
        return appendKeywordIfNeeded(resolved, literal);
    }

    // Non-glossary entity field: use as-is within the entity sub-object
    return appendKeywordIfNeeded(field, literal);
}

/**
 * Appends ".keyword" suffix for string literals on fields that need it.
 * Skips for boolean/number literals (no keyword subfield on those types)
 * and for fields that already use keyword analyzer directly.
 */
function appendKeywordIfNeeded(field, literal) {
    // Non-string literals (boolean, number) don't need .keyword
    if (typeof literal !== 'string') {
        return field;
    }

    const rootField = field.split('.')[0];
    if (KEYWORD_ANALYZER_FIELDS.has(rootField)) {
        return field;
    }

    return field + '.keyword';
}

// --- Wildcard escaping ---

function escapeWildcard(value) {
    return String(value).replace(/([*?])/g, '\\$1');
}

// --- Leaf extraction ---

/**
 * Extracts field path and literal value from a leaf predicate node.
 */
function extractLeaf(node) {
    if (node.value !== undefined) {
        return { fieldPath: node.value, literal: (node.prefix || node.suffix).literal };
    }
    if (node.in_string !== undefined) {
        return { fieldPath: node.in_string, literal: node.search_string.literal };
    }
    if (node.left !== undefined) {
        return { fieldPath: node.left, literal: node.right.literal };
    }
    return {};
}

// --- Compilation ---

/**
 * Compiles a filter tree into Elasticsearch query DSL.
 *
 * @param {object} filter       - Filter tree from scope condition
 * @param {string} entityType   - Entity type (e.g., "user", "entitlement")
 * @param {object} [options]    - Compilation options
 * @param {boolean} [options.catalog] - If true, use catalog field resolution
 * @returns {object} ES query DSL fragment
 */
function compile(filter, entityType, options) {
    const isCatalog = options && options.catalog;

    // Empty filter = match all
    if (!filter || Object.keys(filter).length === 0) {
        return { match_all: {} };
    }

    // Logical combinators
    if (filter.or) {
        const clauses = filter.or.map(child => compile(child, entityType, options));
        return { bool: { should: clauses, minimum_should_match: 1 } };
    }

    if (filter.and) {
        const clauses = filter.and.map(child => compile(child, entityType, options));
        return { bool: { must: clauses } };
    }

    // Leaf predicates
    if (filter.starts_with) {
        const { fieldPath, literal } = extractLeaf(filter.starts_with);
        const esField = resolveField(fieldPath, entityType, literal, isCatalog);
        return { prefix: { [esField]: { value: literal } } };
    }

    if (filter.ends_with) {
        const { fieldPath, literal } = extractLeaf(filter.ends_with);
        const esField = resolveField(fieldPath, entityType, literal, isCatalog);
        return { wildcard: { [esField]: { value: `*${escapeWildcard(literal)}` } } };
    }

    if (filter.contains) {
        const { fieldPath, literal } = extractLeaf(filter.contains);
        const esField = resolveField(fieldPath, entityType, literal, isCatalog);
        return { wildcard: { [esField]: { value: `*${escapeWildcard(literal)}*` } } };
    }

    if (filter.not_contains) {
        const { fieldPath, literal } = extractLeaf(filter.not_contains);
        const esField = resolveField(fieldPath, entityType, literal, isCatalog);
        return { bool: { must_not: [{ wildcard: { [esField]: { value: `*${escapeWildcard(literal)}*` } } }] } };
    }

    if (filter.equals) {
        const { fieldPath, literal } = extractLeaf(filter.equals);
        const esField = resolveField(fieldPath, entityType, literal, isCatalog);
        return { term: { [esField]: literal } };
    }

    if (filter.not_equals) {
        const { fieldPath, literal } = extractLeaf(filter.not_equals);
        const esField = resolveField(fieldPath, entityType, literal, isCatalog);
        return { bool: { must_not: [{ term: { [esField]: literal } }] } };
    }

    // Unknown operator — match nothing (fail closed)
    return { match_none: {} };
}

/**
 * Routes field resolution to the appropriate strategy.
 */
function resolveField(fieldPath, entityType, literal, isCatalog) {
    if (isCatalog) {
        return toCatalogEsField(fieldPath, entityType, literal);
    }
    return toUserEsField(fieldPath, literal);
}

/**
 * Wraps a compiled filter with a catalog item type discriminator.
 *
 * @param {object} compiledFilter - ES query DSL from compile()
 * @param {string} entityType     - "application" | "role" | "entitlement"
 * @returns {object} ES query DSL with type discriminator
 */
function wrapWithItemType(compiledFilter, entityType) {
    const itemType = CATALOG_ITEM_TYPES[entityType];
    if (!itemType) return compiledFilter;

    return {
        bool: {
            must: [
                { term: { 'type.keyword': itemType } },
                compiledFilter,
            ],
        },
    };
}

module.exports = {
    compile,
    wrapWithItemType,
    CATALOG_ENTITY_TYPES,
    CATALOG_ITEM_TYPES,
    // Exported for testing
    toUserEsField,
    toCatalogEsField,
    escapeWildcard,
};