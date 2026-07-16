# Onyx Workspace

Onyx is a dual-environment project consisting of a browser extension (`wxt-app`) and a Next.js administrative dashboard (`wxt-dashboard`).

## Prerequisites

- **Node.js**: v18.0.0 or higher.
- **npm**: v9.0.0 or higher.

## Getting Started

Because this is a multi-project workspace, you must install dependencies in three locations.

### 1. Installation
Run the following commands from the root `Onyx/` directory:

```bash
# 1. Install root orchestrator dependencies
npm install

# 2. Install extension dependencies
cd wxt-app && npm install && cd ..

# 3. Install dashboard dependencies
cd wxt-dashboard && npm install && cd ..
