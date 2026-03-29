const HEADER_PATTERN = /^\s*(graph|flowchart)\b/i;
const EDGE_PATTERN =
  /([A-Za-z0-9_][A-Za-z0-9_-]*)\s*(?:-+|={2,}|\.{2,}|-\.)(?:[^A-Za-z0-9_-]*>+|[^A-Za-z0-9_-]+)\s*([A-Za-z0-9_][A-Za-z0-9_-]*)/g;
const NODE_PATTERN = /\b([A-Za-z0-9_-]+)(?:\(\(([^)]*)\)\)|\(\[([^\]]*)\]\)|\[(.*?)\]|\{(.*?)\}|\("([^"]*)"\)|\('([^']*)'\))/g;
const SUBGRAPH_PATTERN = /^\s*subgraph\s+([A-Za-z0-9_-]+)(?:\s*\[(.+?)\])?/i;
const END_PATTERN = /^\s*end\s*$/i;

function sanitizeName(value) {
  return value.trim().replace(/^["']|["']$/g, "");
}

function inferDirectory(value) {
  const normalized = sanitizeName(value);
  if (!normalized) {
    return null;
  }

  return normalized
    .replace(/\s+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function collectNodeDefinitions(line, aliases, layer, layerByNode) {
  for (const match of line.matchAll(NODE_PATTERN)) {
    const id = match[1];
    const label = match.slice(2).find(Boolean);
    const directory = inferDirectory(label ?? id);

    if (directory) {
      aliases.set(id, directory);
      if (layer) {
        layerByNode.set(id, layer);
        layerByNode.set(directory, layer);
      }
    }
  }
}

function collectSubgraph(line, aliases, layerByNode) {
  const match = line.match(SUBGRAPH_PATTERN);
  if (!match) {
    return null;
  }

  const [, id, label] = match;
  const name = sanitizeName(label ?? id);
  if (name) {
    const directory = inferDirectory(name);
    if (directory) {
      aliases.set(id, directory);
    }
    layerByNode.set(id, name);
    return name;
  }

  return null;
}

function resolveNode(id, aliases) {
  return aliases.get(id) ?? id;
}

function stripNodeLabels(line) {
  return line.replace(NODE_PATTERN, "$1");
}

function ensureSubgraph(subgraphs, name) {
  if (!subgraphs.has(name)) {
    subgraphs.set(name, { name, members: new Set() });
  }

  return subgraphs.get(name);
}

export function parseMermaidArchitecture(source) {
  const aliases = new Map();
  const directories = new Set();
  const layerByNode = new Map();
  const declaredNodes = new Set();
  const subgraphs = new Map();
  const lines = source.split(/\r?\n/);
  const subgraphStack = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("%%") || HEADER_PATTERN.test(line) || /^direction\b/i.test(line)) {
      continue;
    }

    if (END_PATTERN.test(line)) {
      subgraphStack.pop();
      continue;
    }

    const subgraph = collectSubgraph(line, aliases, layerByNode);
    if (subgraph) {
      ensureSubgraph(subgraphs, subgraph);
      subgraphStack.push(subgraph);
      continue;
    }

    collectNodeDefinitions(line, aliases, subgraphStack[subgraphStack.length - 1], layerByNode);

    for (const match of line.matchAll(NODE_PATTERN)) {
      const id = match[1];
      const directory = aliases.get(id);

      if (!directory) {
        continue;
      }

      declaredNodes.add(directory);

      const currentSubgraph = subgraphStack[subgraphStack.length - 1];
      if (currentSubgraph) {
        ensureSubgraph(subgraphs, currentSubgraph).members.add(directory);
      }
    }
  }

  for (const directory of declaredNodes) {
    directories.add(directory);
  }

  const edges = [];
  const edgeKeys = new Set();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("%%") || HEADER_PATTERN.test(line) || /^direction\b/i.test(line)) {
      continue;
    }

    const normalizedLine = stripNodeLabels(rawLine);

    for (const match of normalizedLine.matchAll(EDGE_PATTERN)) {
      const from = resolveNode(match[1], aliases);
      const to = resolveNode(match[2], aliases);
      const key = `${from}->${to}`;

      if (edgeKeys.has(key)) {
        continue;
      }

      edgeKeys.add(key);
      edges.push({ from, to });
      directories.add(from);
      directories.add(to);
    }
  }

  const layers = {};
  for (const directory of directories) {
    const layer = layerByNode.get(directory);
    if (layer) {
      layers[directory] = layer;
    }
  }

  return {
    directories: [...directories],
    edges,
    layers,
    subgraphs: [...subgraphs.values()].map((subgraph) => ({
      name: subgraph.name,
      members: [...subgraph.members]
    }))
  };
}
