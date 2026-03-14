// lib/logger.js
'use strict';

const winston = require('winston');
const config = require('../config');

const logger = winston.createLogger({
    level: config.server.logLevel,
    format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.printf(({ timestamp, level, message }) => {
            return `${timestamp} [${level.toUpperCase()}] ${message}`;
        })
    ),
    transports: [
        new winston.transports.Console(),
    ],
});

module.exports = logger;