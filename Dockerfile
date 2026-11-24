# Dockerfile for sat-fiscal-toolkit web application & BDD test suite
FROM node:20-slim AS test-runner

WORKDIR /app

# Install dependencies using package-lock.json for fast, reproducible builds
COPY web/package*.json ./
RUN npm ci

# Copy application source and test files
COPY web/ ./

# Environment
ENV CI=true
ENV NODE_ENV=test

# Default command: execute all BDD Vitest tests
CMD ["npm", "test"]
