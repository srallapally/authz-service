// app.js
'use strict';

require('dotenv').config();

const express = require('express');
const config = require('./config');
const logger = require('./lib/logger');
const scopeStore = require('./lib/scope-store');
const privilegeRoutes = require('./routes/privilege');

const app = express();
app.use(express.json());

/**
 * Simulate authenticated user from X-User-Id header.
 * In production, this would be replaced by session/JWT middleware.
 */
app.use((req, res, next) => {
    const userId = req.headers['x-user-id'];
    if (userId) {
        req.user = { id: userId };
    }
    next();
});

// Routes
app.use('/privilege', privilegeRoutes);

// Health check
app.get('/health', (req, res) => {
    res.json({ status: 'ok', scopes: scopeStore.getScopes().length });
});

// Error handler
app.use((err, req, res, next) => {
    const status = err.status || 500;
    const message = err.message || 'Internal server error';
    if (status >= 500) {
        logger.error(`${status} ${message}`, { stack: err.stack });
    }
    res.status(status).json({ error: message });
});

async function start() {
    // Initialize scope store before accepting requests
    await scopeStore.start();

    const port = config.server.port;
    app.listen(port, () => {
        logger.info(`IGA Auth Service listening on port ${port}`);
    });
}

start().catch(err => {
    logger.error(`Failed to start: ${err.message}`);
    process.exit(1);
});

module.exports = app;