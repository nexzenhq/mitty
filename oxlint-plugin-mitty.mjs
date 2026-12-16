const EFFECT_HOOKS = new Set(["useEffect", "useLayoutEffect"]);

const FORBIDDEN_PALETTE_PREFIXES = [
  "preact",
  "react",
  "react-dom",
  "@base-ui/react",
  "@solar-icons/react",
  "@/components",
];

const isForbiddenPaletteImport = (source) =>
  FORBIDDEN_PALETTE_PREFIXES.some(
    (prefix) => source === prefix || source.startsWith(`${prefix}/`),
  ) || /(^|\/)components(\/|$)/.test(source);

const isInPalette = (filename) => {
  const normalized = filename.replaceAll("\\", "/");
  return (
    normalized.includes("/lib/palette/") ||
    normalized.startsWith("lib/palette/")
  );
};

const noUnreasonedStateSync = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Require an explicit reason for useEffect/useLayoutEffect calls.",
    },
    messages: {
      avoidEffect:
        'Avoid {{name}} unless syncing with an external system. Derive state in render, act in handlers, or justify with "// oxlint-disable-next-line mitty/no-unreasoned-state-sync -- <why>".',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        let name = null;

        if (callee.type === "Identifier" && EFFECT_HOOKS.has(callee.name)) {
          name = callee.name;
        } else if (
          callee.type === "MemberExpression" &&
          !callee.computed &&
          callee.property.type === "Identifier" &&
          EFFECT_HOOKS.has(callee.property.name)
        ) {
          name = callee.property.name;
        }

        if (!name) return;

        context.report({
          node: callee,
          messageId: "avoidEffect",
          data: { name },
        });
      },
    };
  },
};

const noFrameworkInPalette = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Keep lib/palette/ framework-free by blocking Preact/React/UI imports.",
    },
    messages: {
      forbiddenImport:
        'Keep lib/palette/ framework-free. Do not import "{{source}}" in the palette overlay.',
    },
  },
  create(context) {
    if (!isInPalette(context.filename)) return {};

    const checkSource = (sourceNode) => {
      if (
        !sourceNode ||
        sourceNode.type !== "Literal" ||
        typeof sourceNode.value !== "string"
      ) {
        return;
      }
      if (!isForbiddenPaletteImport(sourceNode.value)) return;

      context.report({
        node: sourceNode,
        messageId: "forbiddenImport",
        data: { source: sourceNode.value },
      });
    };

    return {
      ImportDeclaration(node) {
        checkSource(node.source);
      },
      ExportNamedDeclaration(node) {
        checkSource(node.source);
      },
      ExportAllDeclaration(node) {
        checkSource(node.source);
      },
      ImportExpression(node) {
        checkSource(node.source);
      },
    };
  },
};

export default {
  meta: {
    name: "mitty",
  },
  rules: {
    "no-unreasoned-state-sync": noUnreasonedStateSync,
    "no-framework-in-palette": noFrameworkInPalette,
  },
};
