// lib/es-client.js
'use strict';

const { Client } = require('@elastic/elasticsearch');
const config = require('../config');

const clientOptions = {
    node: config.es.host,
};

if (config.es.apiKey) {
    clientOptions.auth = { apiKey: config.es.apiKey };
}

const client = new Client(clientOptions);

module.exports = client;