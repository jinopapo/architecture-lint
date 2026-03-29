import { parseMermaidArchitecture } from "./parser.js";

function toElementName(directory) {
  return directory
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function trimSlashes(value) {
  return value.replace(/^\/+|\/+$/g, "");
}

function toCapturePattern(directory, baseDir = "") {
  const normalizedDirectory = trimSlashes(directory);
  const normalizedBaseDir = trimSlashes(baseDir);

  if (!normalizedBaseDir) {
    return `${normalizedDirectory}/**/*`;
  }

  return `${normalizedBaseDir}/${normalizedDirectory}/**/*`;
}

function findSameLayerCycle(architecture) {
  const layers = architecture.layers ?? {};
  const adjacency = new Map();
  const inDegree = new Map();
  const sameLayerNodes = new Set();

  for (const edge of architecture.edges) {
    if (edge.from === edge.to) {
      continue;
    }

    const fromLayer = layers[edge.from];
    const toLayer = layers[edge.to];

    if (!fromLayer || fromLayer !== toLayer) {
      continue;
    }

    sameLayerNodes.add(edge.from);
    sameLayerNodes.add(edge.to);

    if (!adjacency.has(edge.from)) {
      adjacency.set(edge.from, new Set());
    }

    if (!adjacency.has(edge.to)) {
      adjacency.set(edge.to, new Set());
    }

    if (!inDegree.has(edge.from)) {
      inDegree.set(edge.from, 0);
    }

    if (!inDegree.has(edge.to)) {
      inDegree.set(edge.to, 0);
    }

    if (!adjacency.get(edge.from).has(edge.to)) {
      adjacency.get(edge.from).add(edge.to);
      inDegree.set(edge.to, inDegree.get(edge.to) + 1);
    }
  }

  if (sameLayerNodes.size === 0) {
    return null;
  }

  const queue = [...sameLayerNodes].filter((node) => (inDegree.get(node) ?? 0) === 0);
  let visited = 0;

  while (queue.length > 0) {
    const node = queue.shift();
    visited += 1;

    for (const next of adjacency.get(node) ?? []) {
      const nextDegree = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDegree);
      if (nextDegree === 0) {
        queue.push(next);
      }
    }
  }

  if (visited === sameLayerNodes.size) {
    return null;
  }

  const cycleNodes = [...sameLayerNodes].filter((node) => (inDegree.get(node) ?? 0) > 0);
  const layer = layers[cycleNodes[0]];
  return { layer, nodes: cycleNodes.sort((a, b) => a.localeCompare(b)) };
}

export function createBoundaryModel(architecture, options = {}) {
  const { baseDir = "" } = options;
  const sameLayerCycle = findSameLayerCycle(architecture);

  if (sameLayerCycle) {
    throw new Error(
      `Circular dependencies detected within layer "${sameLayerCycle.layer}": ${sameLayerCycle.nodes.join(", ")}`
    );
  }

  const elements = architecture.directories
    .slice()
    .sort((a, b) => a.localeCompare(b))
    .map((directory) => ({
      type: toElementName(directory),
      directory,
      pattern: toCapturePattern(directory, baseDir)
    }));

  const elementByDirectory = new Map(elements.map((element) => [element.directory, element]));
  const allowsByDirectory = new Map(elements.map((element) => [element.directory, new Set()]));

  for (const edge of architecture.edges) {
    const from = elementByDirectory.get(edge.from);
    const to = elementByDirectory.get(edge.to);
    if (from && to) {
      allowsByDirectory.get(from.directory).add(to.type);
    }
  }

  const rules = elements.map((element) => ({
    from: element.type,
    allow: [...allowsByDirectory.get(element.directory)].sort((a, b) => a.localeCompare(b))
  }));

  return { elements, rules };
}

function renderFlatConfig(model) {
  return `import boundaries from "eslint-plugin-boundaries";

export default [
  {
    plugins: {
      boundaries
    },
    settings: {
      "boundaries/elements": ${JSON.stringify(
        model.elements.map((element) => ({
          type: element.type,
          pattern: element.pattern
        })),
        null,
        2
      )}
    },
    rules: {
      "boundaries/element-types": [
        "error",
        {
          default: "disallow",
          rules: ${JSON.stringify(model.rules, null, 2)}
        }
      ]
    }
  }
];
`;
}

function renderLegacyConfig(model) {
  return `module.exports = {
  plugins: ["boundaries"],
  settings: {
    "boundaries/elements": ${JSON.stringify(
      model.elements.map((element) => ({
        type: element.type,
        pattern: element.pattern
      })),
      null,
      2
    )}
  },
  rules: {
    "boundaries/element-types": [
      "error",
      {
        default: "disallow",
        rules: ${JSON.stringify(model.rules, null, 2)}
      }
    ]
  }
};
`;
}

export function generateEslintConfigFromMermaid(source, options = {}) {
  const architecture = parseMermaidArchitecture(source);
  const model = createBoundaryModel(architecture, {
    baseDir: options.baseDir
  });

  if (options.format === "legacy") {
    return renderLegacyConfig(model);
  }

  return renderFlatConfig(model);
}
