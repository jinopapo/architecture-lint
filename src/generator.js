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

function isFilePath(value) {
  const lastSegment = trimSlashes(value).split("/").pop() ?? "";
  return /\.[A-Za-z0-9]+$/.test(lastSegment);
}

function toCapturePattern(directory, baseDir = "") {
  const normalizedDirectory = trimSlashes(directory);
  const normalizedBaseDir = trimSlashes(baseDir);

  if (isFilePath(normalizedDirectory)) {
    if (!normalizedBaseDir) {
      return normalizedDirectory;
    }

    return `${normalizedBaseDir}/${normalizedDirectory}`;
  }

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

function chooseRepresentativePattern(members, baseDir = "") {
  const normalizedMembers = members.slice().sort((a, b) => a.localeCompare(b));
  const rootDirectories = normalizedMembers.filter((member) => !member.includes("/"));

  if (rootDirectories.length > 0) {
    return toCapturePattern(rootDirectories[0], baseDir);
  }

  if (normalizedMembers.length === 0) {
    return null;
  }

  const firstSegments = [...new Set(normalizedMembers.map((member) => member.split("/")[0]))];
  if (firstSegments.length === 1) {
    const root = firstSegments[0];
    const normalizedBaseDir = trimSlashes(baseDir);
    const relativeSegments = normalizedMembers.map((member) => member.split("/").slice(1));
    const allDirectChildren = relativeSegments.every((segments) => segments.length === 1);
    const allNestedOneLevel = relativeSegments.every((segments) => segments.length === 2);
    const hasFile = normalizedMembers.some((member) => isFilePath(member));

    let suffix = "**/*";
    if (allDirectChildren && !hasFile) {
      suffix = "*";
    } else if (allNestedOneLevel && !hasFile) {
      suffix = "*";
    } else if (allDirectChildren && hasFile) {
      suffix = "**/*";
    }

    if (!normalizedBaseDir) {
      return `${root}/${suffix}`;
    }
    return `${normalizedBaseDir}/${root}/${suffix}`;
  }

  return toCapturePattern(normalizedMembers[0], baseDir);
}

function analyzePatternSpecificity(pattern) {
  const segments = trimSlashes(pattern).split("/").filter(Boolean);

  return {
    isFilePattern: isFilePath(pattern),
    fixedSegmentCount: segments.filter((segment) => !segment.includes("*")).length,
    doubleStarCount: segments.filter((segment) => segment.includes("**")).length,
    singleStarCount: segments.filter((segment) => segment.includes("*") && !segment.includes("**")).length,
    segmentCount: segments.length,
    patternLength: pattern.length
  };
}

function compareElementSpecificity(left, right) {
  const leftSpecificity = analyzePatternSpecificity(left.pattern);
  const rightSpecificity = analyzePatternSpecificity(right.pattern);

  if (leftSpecificity.isFilePattern !== rightSpecificity.isFilePattern) {
    return leftSpecificity.isFilePattern ? -1 : 1;
  }

  if (leftSpecificity.fixedSegmentCount !== rightSpecificity.fixedSegmentCount) {
    return rightSpecificity.fixedSegmentCount - leftSpecificity.fixedSegmentCount;
  }

  if (leftSpecificity.doubleStarCount !== rightSpecificity.doubleStarCount) {
    return leftSpecificity.doubleStarCount - rightSpecificity.doubleStarCount;
  }

  if (leftSpecificity.singleStarCount !== rightSpecificity.singleStarCount) {
    return leftSpecificity.singleStarCount - rightSpecificity.singleStarCount;
  }

  if (leftSpecificity.segmentCount !== rightSpecificity.segmentCount) {
    return rightSpecificity.segmentCount - leftSpecificity.segmentCount;
  }

  if (leftSpecificity.patternLength !== rightSpecificity.patternLength) {
    return rightSpecificity.patternLength - leftSpecificity.patternLength;
  }

  return left.type.localeCompare(right.type);
}

function getRenderedElements(model, boundariesVersion = "5") {
  if (boundariesVersion !== "6") {
    return model.elements;
  }

  return model.elements.slice().sort(compareElementSpecificity);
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

  const existingDirectories = new Set(elements.map((element) => element.directory));
  const extraElements = (architecture.subgraphs ?? [])
    .filter((subgraph) => !existingDirectories.has(subgraph.name))
    .map((subgraph) => {
      const pattern = chooseRepresentativePattern(subgraph.members, baseDir);
      if (!pattern) {
        return null;
      }

      return {
        type: toElementName(subgraph.name),
        directory: subgraph.name,
        pattern
      };
    })
    .filter(Boolean);

  const mergedElements = [...elements, ...extraElements].sort((a, b) => a.type.localeCompare(b.type));

  const elementByDirectory = new Map(mergedElements.map((element) => [element.directory, element]));
  const allowsByDirectory = new Map(mergedElements.map((element) => [element.directory, new Set()]));

  for (const edge of architecture.edges) {
    const from = elementByDirectory.get(edge.from);
    const to = elementByDirectory.get(edge.to);
    if (from && to) {
      allowsByDirectory.get(from.directory).add(to.type);
    }
  }

  const rules = mergedElements.map((element) => ({
    from: element.type,
    allow: [...allowsByDirectory.get(element.directory)].sort((a, b) => a.localeCompare(b))
  }));

  return { elements: mergedElements, rules };
}

function createLegacyRuleEntries(model) {
  return model.rules.map((rule) => ({
    from: rule.from,
    allow: rule.allow
  }));
}

function createV6RuleEntries(model) {
  return model.rules.map((rule) => ({
    from: {
      type: rule.from
    },
    allow: rule.allow.map((allowedType) => ({
      to: {
        type: allowedType
      }
    }))
  }));
}

function createRenderedRuleConfig(model, boundariesVersion = "5") {
  if (boundariesVersion === "6") {
    return {
      ruleName: "boundaries/dependencies",
      rules: createV6RuleEntries(model)
    };
  }

  return {
    ruleName: "boundaries/element-types",
    rules: createLegacyRuleEntries(model)
  };
}

function renderFlatConfig(model, options = {}) {
  const { boundariesVersion = "5" } = options;
  const renderedRuleConfig = createRenderedRuleConfig(model, boundariesVersion);
  const renderedElements = getRenderedElements(model, boundariesVersion);

  return `import boundaries from 'eslint-plugin-boundaries';

const architectureElements = ${JSON.stringify(
    renderedElements.map((element) => ({
      type: element.type,
      pattern: element.pattern
    })),
    null,
    2
  )};

const architectureRules = ${JSON.stringify(renderedRuleConfig.rules, null, 2)};

export default [
  {
    files: ['core/**/*.{ts,tsx}', 'electron/**/*.ts', 'src/**/*.{ts,tsx}'],
    plugins: {
      boundaries
    },
    settings: {
      'boundaries/elements': architectureElements
    },
    rules: {
      '${renderedRuleConfig.ruleName}': [
        'error',
        {
          default: 'disallow',
          rules: architectureRules
        }
      ]
    }
  }
];
`;
}

function renderLegacyConfig(model, options = {}) {
  const { boundariesVersion = "5" } = options;
  const renderedRuleConfig = createRenderedRuleConfig(model, boundariesVersion);
  const renderedElements = getRenderedElements(model, boundariesVersion);

  return `module.exports = {
  plugins: ["boundaries"],
  settings: {
    "boundaries/elements": ${JSON.stringify(
      renderedElements.map((element) => ({
        type: element.type,
        pattern: element.pattern
      })),
      null,
      2
    )}
  },
  rules: {
    "${renderedRuleConfig.ruleName}": [
      "error",
      {
        default: "disallow",
        rules: ${JSON.stringify(renderedRuleConfig.rules, null, 2)}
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
    return renderLegacyConfig(model, {
      boundariesVersion: options.boundariesVersion
    });
  }

  return renderFlatConfig(model, {
    boundariesVersion: options.boundariesVersion
  });
}
