import OBR, { buildImage } from "@owlbear-rodeo/sdk";

const EXTENSION_ID = "com.bless.transformation-fx";
const SCENE_LIBRARY_KEY = `${EXTENSION_ID}/library`;
const TOKEN_DATA_KEY = `${EXTENSION_ID}/token`;
const ALLOW_PREFIX = `${EXTENSION_ID}/allow/`;
const MENU_PREFIX = `${EXTENSION_ID}/menu/`;

let library = [];
let menuIds = [];
let refreshTimer = null;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getLibrary() {
  const metadata = await OBR.scene.getMetadata();
  const value = metadata[SCENE_LIBRARY_KEY];
  return Array.isArray(value) ? value : [];
}

function menuFilter(transformationId, active = false) {
  const tokenPath = [
    "metadata",
    TOKEN_DATA_KEY,
    "activeTransformationId"
  ];

  const filters = [
    { key: "layer", value: "CHARACTER" },
    { key: "type", value: "IMAGE" }
  ];

  if (active) {
    filters.push({ key: tokenPath, value: transformationId });
  } else {
    filters.push({
      key: ["metadata", `${ALLOW_PREFIX}${transformationId}`],
      value: true
    });
    filters.push({
      key: tokenPath,
      value: transformationId,
      operator: "!="
    });
  }

  return { permissions: ["UPDATE"], every: filters };
}

async function updateToken(tokenId, callback) {
  await OBR.scene.items.updateItems([tokenId], (items) => {
    if (items.length) callback(items[0]);
  });
}

async function shakeAndSwap(tokenId, swapAtHalfway) {
  const steps = 18;
  const durationPerStep = 20;
  const items = await OBR.scene.items.getItems([tokenId]);

  if (!items.length) throw new Error("Token não encontrado.");

  const [dispatch, stop] = await OBR.interaction.startItemInteraction(items);
  const basePosition = { ...items[0].position };

  try {
    for (let step = 1; step <= steps; step++) {
      const progress = step / steps;
      // Tremor lateral com amplitude decrescente, sempre relativo à posição inicial.
      const envelope = 1 - progress;
      const offsetX = Math.sin(progress * Math.PI * 8) * 7 * envelope;
      const offsetY = Math.cos(progress * Math.PI * 8) * 2.5 * envelope;

      dispatch((draft) => {
        draft[0].position = {
          x: basePosition.x + offsetX,
          y: basePosition.y + offsetY
        };
      });

      if (step === steps / 2) await swapAtHalfway();
      await delay(durationPerStep);
    }

    // Garante que o token termine exatamente onde começou.
    dispatch((draft) => {
      draft[0].position = { ...basePosition };
    });
  } finally {
    stop();
  }
}

function makeOverlay(token, effect) {
  const baseScale = token.scale || { x: 1, y: 1 };
  return buildImage(effect.image, effect.grid)
    .position(token.position)
    .rotation(token.rotation || 0)
    .scale({
      x: (baseScale.x || 1) * 1.65,
      y: (baseScale.y || 1) * 1.65
    })
    .layer("ATTACHMENT")
    .attachedTo(token.id)
    .metadata({ [`${EXTENSION_ID}/overlay`]: true })
    .disableHit(true)
    .locked(true)
    .build();
}

async function transformToken(tokenId, transformationId) {
  const transformation = library.find((entry) => entry.id === transformationId);
  if (!transformation) return;

  const found = await OBR.scene.items.getItems([tokenId]);
  const token = found[0];
  if (!token || token.type !== "IMAGE" || token.layer !== "CHARACTER") return;

  const tokenData = token.metadata?.[TOKEN_DATA_KEY] || {};
  if (tokenData.transitioning || tokenData.activeTransformationId) return;
  if (token.metadata?.[`${ALLOW_PREFIX}${transformationId}`] !== true) return;

  const original = {
    image: token.image,
    grid: token.grid,
    scale: token.scale,
    rotation: token.rotation || 0
  };

  await updateToken(tokenId, (item) => {
    item.metadata ||= {};
    item.metadata[TOKEN_DATA_KEY] = {
      ...tokenData,
      transitioning: true,
      activeTransformationId: transformationId,
      original,
      overlayId: null
    };
  });

  let overlay;
  try {
    overlay = makeOverlay(token, transformation.effect);
    await OBR.scene.items.addItems([overlay]);

    await updateToken(tokenId, (item) => {
      const data = item.metadata[TOKEN_DATA_KEY];
      item.metadata[TOKEN_DATA_KEY] = { ...data, overlayId: overlay.id };
    });

    await shakeAndSwap(tokenId, async () => {
      await updateToken(tokenId, (item) => {
        item.image = transformation.alternateToken.image;
        item.grid = transformation.alternateToken.grid;
      });
    });

    await updateToken(tokenId, (item) => {
      const data = item.metadata[TOKEN_DATA_KEY];
      item.metadata[TOKEN_DATA_KEY] = { ...data, transitioning: false };
    });
  } catch (error) {
    console.error("Falha na transformação:", error);
    if (overlay?.id) {
      try { await OBR.scene.items.deleteItems([overlay.id]); } catch {}
    }
    await updateToken(tokenId, (item) => {
      item.image = original.image;
      item.grid = original.grid;
      item.scale = original.scale;
      item.rotation = original.rotation;
      const data = item.metadata[TOKEN_DATA_KEY] || {};
      item.metadata[TOKEN_DATA_KEY] = {
        ...data,
        transitioning: false,
        activeTransformationId: null,
        original: null,
        overlayId: null
      };
    });
  }
}

async function revertToken(tokenId, transformationId) {
  const found = await OBR.scene.items.getItems([tokenId]);
  const token = found[0];
  if (!token) return;

  const data = token.metadata?.[TOKEN_DATA_KEY];
  if (!data || data.transitioning) return;
  if (data.activeTransformationId !== transformationId || !data.original) return;

  const original = data.original;
  const overlayId = data.overlayId;

  try {
    await updateToken(tokenId, (item) => {
      item.metadata[TOKEN_DATA_KEY] = {
        ...item.metadata[TOKEN_DATA_KEY],
        transitioning: true
      };
    });

    await shakeAndSwap(tokenId, async () => {
      await updateToken(tokenId, (item) => {
        item.image = original.image;
        item.grid = original.grid;
        item.scale = original.scale;
      });
    });

    if (overlayId) await OBR.scene.items.deleteItems([overlayId]);

    await updateToken(tokenId, (item) => {
      const current = item.metadata[TOKEN_DATA_KEY] || {};
      item.metadata[TOKEN_DATA_KEY] = {
        ...current,
        transitioning: false,
        activeTransformationId: null,
        original: null,
        overlayId: null
      };
    });
  } catch (error) {
    console.error("Erro ao reverter transformação:", error);
    await updateToken(tokenId, (item) => {
      item.image = original.image;
      item.grid = original.grid;
      item.scale = original.scale;
      item.rotation = original.rotation;
      const current = item.metadata[TOKEN_DATA_KEY] || {};
      item.metadata[TOKEN_DATA_KEY] = {
        ...current,
        transitioning: false,
        activeTransformationId: null,
        original: null,
        overlayId: null
      };
    });
    if (overlayId) {
      try { await OBR.scene.items.deleteItems([overlayId]); } catch {}
    }
  }
}

async function cleanupOrphanedOverlays(items) {
  const ids = new Set(items.map((item) => item.id));
  const orphanIds = items
    .filter((item) =>
      item.layer === "ATTACHMENT" &&
      item.attachedTo &&
      !ids.has(item.attachedTo) &&
      item.metadata?.[`${EXTENSION_ID}/overlay`] === true
    )
    .map((item) => item.id);

  if (orphanIds.length) {
    try { await OBR.scene.items.deleteItems(orphanIds); } catch {}
  }
}

async function rebuildContextMenus() {
  for (const id of menuIds) {
    try { await OBR.contextMenu.remove(id); } catch {}
  }
  menuIds = [];

  for (const transformation of library) {
    const transformMenuId = `${MENU_PREFIX}transform/${transformation.id}`;
    const revertMenuId = `${MENU_PREFIX}revert/${transformation.id}`;

    await OBR.contextMenu.create({
      id: transformMenuId,
      icons: [{
        icon: "/transform.svg",
        label: `Transformar: ${transformation.name}`,
        filter: menuFilter(transformation.id, false)
      }],
      async onClick(context) {
        for (const item of context.items) {
          await transformToken(item.id, transformation.id);
        }
      }
    });
    menuIds.push(transformMenuId);

    await OBR.contextMenu.create({
      id: revertMenuId,
      icons: [{
        icon: "/revert.svg",
        label: `Reverter: ${transformation.name}`,
        filter: menuFilter(transformation.id, true)
      }],
      async onClick(context) {
        for (const item of context.items) {
          await revertToken(item.id, transformation.id);
        }
      }
    });
    menuIds.push(revertMenuId);
  }
}

async function refresh() {
  library = await getLibrary();
  await rebuildContextMenus();
}

OBR.onReady(async () => {
  try {
    await refresh();

    OBR.scene.onMetadataChange(() => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => refresh().catch(console.error), 120);
    });

    OBR.scene.items.onChange((items) => {
      cleanupOrphanedOverlays(items).catch(console.error);
    });

    OBR.scene.onReadyChange((ready) => {
      if (ready) refresh().catch(console.error);
    });
  } catch (error) {
    console.error("Transformation FX background não iniciou:", error);
  }
});
