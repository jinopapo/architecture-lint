import test from "node:test";
import assert from "node:assert/strict";
import { parseMermaidArchitecture } from "../src/parser.js";
import { createBoundaryModel, generateEslintConfigFromMermaid } from "../src/generator.js";

test("parseMermaidArchitecture resolves aliases and edges", () => {
  const source = `flowchart LR
    app[apps/web] --> shared[packages/shared]
    app --> feature[packages/feature]
    %% comment
  `;

  const architecture = parseMermaidArchitecture(source);

  assert.deepEqual(architecture.directories.sort(), [
    "apps/web",
    "packages/feature",
    "packages/shared"
  ]);
  assert.deepEqual(architecture.edges, [
    { from: "apps/web", to: "packages/shared" },
    { from: "apps/web", to: "packages/feature" }
  ]);
});

test("parseMermaidArchitecture resolves aliases declared after edges", () => {
  const source = `flowchart LR
    app --> shared
    app[apps/web]
    shared[packages/shared]
    app --> shared
  `;

  const architecture = parseMermaidArchitecture(source);

  assert.deepEqual(architecture.directories.sort(), [
    "apps/web",
    "packages/shared"
  ]);
  assert.deepEqual(architecture.edges, [
    { from: "apps/web", to: "packages/shared" }
  ]);
  assert.deepEqual(architecture.layers, {});
});

test("createBoundaryModel allows only explicitly declared dependencies", () => {
  const model = createBoundaryModel({
    directories: ["apps/web", "packages/shared"],
    edges: [{ from: "apps/web", to: "packages/shared" }],
    layers: {}
  });

  assert.deepEqual(model.elements, [
    {
      type: "apps_web",
      directory: "apps/web",
      pattern: "apps/web/**/*"
    },
    {
      type: "packages_shared",
      directory: "packages/shared",
      pattern: "packages/shared/**/*"
    }
  ]);

  assert.deepEqual(model.rules, [
    {
      from: "apps_web",
      allow: ["packages_shared"]
    },
    {
      from: "packages_shared",
      allow: []
    }
  ]);
});

test("createBoundaryModel allows self-dependencies only when explicitly declared", () => {
  const model = createBoundaryModel({
    directories: ["packages/domain-user"],
    edges: [{ from: "packages/domain-user", to: "packages/domain-user" }],
    layers: {
      "packages/domain-user": "domain"
    }
  });

  assert.deepEqual(model.rules, [
    {
      from: "packages_domain_user",
      allow: ["packages_domain_user"]
    }
  ]);
});

test("parseMermaidArchitecture tracks directories declared in the same subgraph as one layer", () => {
  const source = `flowchart TD
    subgraph domain [domain]
      user[packages/domain-user]
      order[packages/domain-order]
    end
    user --> order
  `;

  const architecture = parseMermaidArchitecture(source);

  assert.deepEqual(architecture.layers, {
    domain: "domain",
    "packages/domain-order": "domain",
    "packages/domain-user": "domain"
  });
});

test("createBoundaryModel allows same-layer dependencies when they are acyclic", () => {
  const model = createBoundaryModel({
    directories: ["packages/domain-order", "packages/domain-user"],
    edges: [{ from: "packages/domain-user", to: "packages/domain-order" }],
    layers: {
      "packages/domain-order": "domain",
      "packages/domain-user": "domain"
    }
  });

  assert.deepEqual(model.rules, [
    {
      from: "packages_domain_order",
      allow: []
    },
    {
      from: "packages_domain_user",
      allow: ["packages_domain_order"]
    }
  ]);
});

test("createBoundaryModel rejects circular dependencies within the same layer", () => {
  assert.throws(
    () =>
      createBoundaryModel({
        directories: ["packages/domain-order", "packages/domain-user"],
        edges: [
          { from: "packages/domain-user", to: "packages/domain-order" },
          { from: "packages/domain-order", to: "packages/domain-user" }
        ],
        layers: {
          "packages/domain-order": "domain",
          "packages/domain-user": "domain"
        }
      }),
    /Circular dependencies detected within layer "domain"/
  );
});

test("generateEslintConfigFromMermaid renders flat config", () => {
  const source = `graph TD
    ui[apps/web/ui] --> domain[packages/domain]
    ui --> shared[packages/shared]
  `;

  const output = generateEslintConfigFromMermaid(source);

  assert.match(output, /import boundaries from "eslint-plugin-boundaries";/);
  assert.match(output, /"type": "apps_web_ui"/);
  assert.match(output, /"pattern": "packages\/domain\/\*\*\/\*"/);
  assert.match(output, /"from": "apps_web_ui"/);
  assert.match(output, /"allow": \[/);
});

test("generateEslintConfigFromMermaid supports baseDir and legacy output", () => {
  const source = `graph TD
    app[apps/web] --> shared[packages/shared]
  `;

  const output = generateEslintConfigFromMermaid(source, {
    format: "legacy",
    baseDir: "src"
  });

  assert.match(output, /module\.exports = {/);
  assert.match(output, /"pattern": "src\/apps\/web\/\*\*\/\*"/);
  assert.match(output, /"pattern": "src\/packages\/shared\/\*\*\/\*"/);
});
