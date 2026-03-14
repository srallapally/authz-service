// lib/condition-evaluator.js
'use strict';

/**
 * Resolves a dot-delimited field path against an attribute bag.
 *
 * @param {object} attributes - Entity attribute bag
 * @param {string} fieldPath  - Dot-delimited path (e.g., "manager.userName")
 * @returns {*} Resolved value, or undefined if not found
 */
function resolveField(attributes, fieldPath) {
    const parts = fieldPath.split('.');
    let current = attributes;
    for (const part of parts) {
        if (current == null || typeof current !== 'object') return undefined;
        current = current[part];
    }
    return current;
}

/**
 * Resolves a glossary field path against a catalog document.
 *
 * Catalog documents store glossary data as:
 *   glossary.idx./<entityType>.<fieldName>
 *
 * @param {object} attributes   - Catalog document
 * @param {string} glossaryField - Field name after "glossary." (e.g., "requestable")
 * @param {string} entityType   - Entity type (e.g., "entitlement", "role")
 * @returns {*} Resolved value, or undefined
 */
function resolveGlossaryField(attributes, glossaryField, entityType) {
    const idx = attributes && attributes.glossary && attributes.glossary.idx;
    if (!idx) return undefined;

    const entityBucket = idx[`/${entityType}`];
    if (!entityBucket) return undefined;

    return entityBucket[glossaryField];
}

/**
 * Extracts the field path and literal value from a leaf predicate node.
 *
 * Shape 1 (starts_with, ends_with): { prefix/suffix: { literal }, value: fieldPath }
 * Shape 2 (contains, not_contains): { search_string: { literal }, in_string: fieldPath }
 * Shape 3 (equals, not_equals):     { right: { literal }, left: fieldPath }
 */
function extractLeaf(node, entityPrefix) {
    let fieldPath, literal;

    if (node.value !== undefined) {
        fieldPath = node.value;
        literal = (node.prefix || node.suffix).literal;
    } else if (node.in_string !== undefined) {
        fieldPath = node.in_string;
        literal = node.search_string.literal;
    } else if (node.left !== undefined) {
        fieldPath = node.left;
        literal = node.right.literal;
    }

    // Strip entity prefix: "user.userName" → "userName"
    // or "catalog.entitlement.glossary.X" → "glossary.X"
    if (entityPrefix && fieldPath && fieldPath.startsWith(entityPrefix + '.')) {
        fieldPath = fieldPath.slice(entityPrefix.length + 1);
    }

    return { fieldPath, literal };
}

/**
 * Resolves a field value from an attribute bag, handling glossary paths
 * for catalog entities.
 *
 * @param {object} attributes     - Entity attribute bag
 * @param {string} fieldPath      - Stripped field path (e.g., "userName" or "glossary.requestable")
 * @param {string|null} catalogEntityType - If set, enables glossary resolution
 * @returns {*} Resolved value
 */
function resolveValue(attributes, fieldPath, catalogEntityType) {
    // Glossary field resolution for catalog entities
    if (catalogEntityType && fieldPath.startsWith('glossary.')) {
        const glossaryField = fieldPath.slice(9); // strip "glossary."
        return resolveGlossaryField(attributes, glossaryField, catalogEntityType);
    }

    return resolveField(attributes, fieldPath);
}

/**
 * Compares two values, coercing to matching types.
 * Handles boolean-to-string and string-to-boolean comparisons.
 */
function valuesEqual(fieldValue, literal) {
    if (fieldValue === literal) return true;

    // Boolean comparison: field is boolean, literal might be string or vice versa
    if (typeof literal === 'boolean') {
        if (typeof fieldValue === 'string') {
            return (literal === true && fieldValue === 'true') ||
                (literal === false && fieldValue === 'false');
        }
        return fieldValue === literal;
    }

    // Default: string comparison
    return String(fieldValue) === String(literal);
}

/**
 * Evaluates a filter tree against an attribute bag.
 *
 * @param {object} filter       - Filter tree from scope condition
 * @param {object} attributes   - Entity attribute bag
 * @param {string} entityPrefix - Prefix to strip from field paths (e.g., "user" or "catalog.entitlement")
 * @returns {boolean}
 */
function evaluate(filter, attributes, entityPrefix) {
    // Determine if this is a catalog entity evaluation
    // "catalog.entitlement" → catalogEntityType = "entitlement"
    let catalogEntityType = null;
    if (entityPrefix && entityPrefix.startsWith('catalog.')) {
        catalogEntityType = entityPrefix.slice(8);
    }

    return _evaluate(filter, attributes, entityPrefix, catalogEntityType);
}

function _evaluate(filter, attributes, entityPrefix, catalogEntityType) {
    // Empty filter = match all
    if (!filter || Object.keys(filter).length === 0) {
        return true;
    }

    // Logical combinators
    if (filter.or) {
        for (const child of filter.or) {
            if (_evaluate(child, attributes, entityPrefix, catalogEntityType)) return true;
        }
        return false;
    }

    if (filter.and) {
        for (const child of filter.and) {
            if (!_evaluate(child, attributes, entityPrefix, catalogEntityType)) return false;
        }
        return true;
    }

    // Leaf predicates
    if (filter.starts_with) {
        const { fieldPath, literal } = extractLeaf(filter.starts_with, entityPrefix);
        const value = resolveValue(attributes, fieldPath, catalogEntityType);
        return value != null && String(value).startsWith(String(literal));
    }

    if (filter.ends_with) {
        const { fieldPath, literal } = extractLeaf(filter.ends_with, entityPrefix);
        const value = resolveValue(attributes, fieldPath, catalogEntityType);
        return value != null && String(value).endsWith(String(literal));
    }

    if (filter.contains) {
        const { fieldPath, literal } = extractLeaf(filter.contains, entityPrefix);
        const value = resolveValue(attributes, fieldPath, catalogEntityType);
        return value != null && String(value).includes(String(literal));
    }

    if (filter.not_contains) {
        const { fieldPath, literal } = extractLeaf(filter.not_contains, entityPrefix);
        const value = resolveValue(attributes, fieldPath, catalogEntityType);
        return value == null || !String(value).includes(String(literal));
    }

    if (filter.equals) {
        const { fieldPath, literal } = extractLeaf(filter.equals, entityPrefix);
        const value = resolveValue(attributes, fieldPath, catalogEntityType);
        return value != null && valuesEqual(value, literal);
    }

    if (filter.not_equals) {
        const { fieldPath, literal } = extractLeaf(filter.not_equals, entityPrefix);
        const value = resolveValue(attributes, fieldPath, catalogEntityType);
        return value == null || !valuesEqual(value, literal);
    }

    // Unknown operator — fail closed
    return false;
}

module.exports = { evaluate, resolveField };