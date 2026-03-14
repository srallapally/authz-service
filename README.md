# IGA Authorization Service

IGA Authorization Service for runtime scope evaluation and ES predicate compilation. This service evaluates permissions for users against various entities (applications, roles, entitlements) based on defined governance scopes.

## Overview

The `iga-auth-service` provides a set of APIs to:
- List all privileges for an authenticated user.
- Get permissions for a specific entity type (e.g., `user`, `application`, `role`, `entitlement`).
- Get permissions for a specific entity instance.

It leverages Elasticsearch (ES) for storing governance scopes, enriched user data, and entity information. It compiles governance scope predicates into ES queries or evaluates them at runtime.

## Requirements

- **Node.js**: `^22.0.0` (as specified in `package.json`).
- **Elasticsearch**: A running instance (local or Elastic Cloud).
- **Python 3**: Required for the data seeding script (`utils/seed_data.sh`).

## Setup

1.  **Clone the repository**:
    ```bash
    git clone <repository-url>
    cd authz-service
    ```

2.  **Install dependencies**:
    ```bash
    npm install
    ```

3.  **Configure Environment Variables**:
    Create a `.env` file in the root directory (see [Environment Variables](#environment-variables)).

4.  **Initialize Elasticsearch**:
    The service requires specific indexes and mappings. Use the provided utility scripts:

    ```bash
    # Create indexes
    ./utils/create_es_indexes.sh --es-host http://localhost:9200

    # Load seed data
    ./utils/seed_data.sh --es-host http://localhost:9200
    ```
    *Note: Use `--api-key` and `--prefix` if applicable.*

## Running the Service

- **Production Mode**:
    ```bash
    npm start
    ```

- **Development Mode (with auto-reload)**:
    ```bash
    npm run dev
    ```

The service will be available at `http://localhost:3000` (by default).

## Scripts

The following scripts are available in `package.json`:
- `start`: Runs the service using `node app.js`.
- `dev`: Runs the service in watch mode using `node --watch app.js`.

Utility scripts in `utils/`:
- `create_es_indexes.sh`: Creates required ES indexes with mappings from `utils/mappings/`.
- `seed_data.sh`: Loads initial data from `utils/seed-data/` into ES indexes.

## Environment Variables

The service can be configured using the following environment variables (via a `.env` file or directly):

| Variable | Description | Default |
| :--- | :--- | :--- |
| `PORT` | Port for the Express server | `3000` |
| `LOG_LEVEL` | Logging level (`debug`, `info`, `warn`, `error`) | `info` |
| `ES_HOST` | Elasticsearch host URL | `http://localhost:9200` |
| `ES_API_KEY` | Elasticsearch API Key (for Elastic Cloud) | (none) |
| `ES_INDEX_PREFIX` | Prefix for Elasticsearch indexes | (none) |
| `SCOPE_REFRESH_INTERVAL_MS` | Interval for refreshing scopes from ES | `10000` |
| `USER_CACHE_TTL_MS` | Time-to-live for user attribute cache | `30000` |
| `USER_CACHE_MAX_ENTRIES` | Maximum number of entries in user cache | `1000` |

## API Endpoints

### Authentication
The service currently simulates authentication using the `X-User-Id` header.
- **Header**: `X-User-Id: <user-id>`

### Endpoints
- `GET /health`: Health check and status of the scope store.
- `POST /privilege?_action=listPrivileges`: Lists all privileges for the authenticated user.
- `GET /privilege/:entityType`: Gets permissions for the specified entity type (`user`, `application`, `role`, `entitlement`).
- `GET /privilege/:entityType/:entityId`: Gets permissions for a specific entity instance.

## Project Structure

- `app.js`: Main entry point and Express application setup.
- `config/`: Configuration management.
- `lib/`: Core service logic (auth service, scope store, ES client, etc.).
- `middleware/`: Express middleware (e.g., auth filters).
- `routes/`: API route definitions.
- `utils/`: Setup scripts, ES mappings, and seed data.

## Tests

- **TODO**: No automated tests are currently implemented. 

## License

- **TODO**: Specify the license for this project.
