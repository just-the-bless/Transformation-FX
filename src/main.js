import OBR, { buildImage } from "@owlbear-rodeo/sdk";
import "./style.css";

const EXTENSION_ID = "com.bless.transformation-fx";
const SCENE_LIBRARY_KEY = `${EXTENSION_ID}/library`;
const TOKEN_DATA_KEY = `${EXTENSION_ID}/token`;
const ALLOW_PREFIX = `${EXTENSION_ID}/allow/`;
const MENU_PREFIX = `${EXTENSION_ID}/menu/`;

const $ = (selector) => document.querySelector(selector);

let role = "PLAYER";
let library = [];
let selectedAlternateToken = null;
let selectedEffect = null;
let menuIds = [];
let refreshTimer = null;

const setStatus = (message) => {
  $("#status").textContent = message;
};

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function safeAsset(download) {
  if (!download?.image?.url) {
    throw new Error("O seletor não retornou uma imagem com URL utilizável.");
  }
  return {
    name: download.name || "Imagem sem nome",
    image: download.image,
    grid: download.grid || { dpi: 1, offset: { x: 0, y: 0 } },
    scale: download.scale || { x: 1, y: 1 }
  };
}

async function getLibrary() {
  const metadata = await OBR.scene.getMetadata();
  const value = metadata[SCENE_LIBRARY_KEY];
  return Array.isArray(value) ? value : [];
}

async function saveLibrary(nextLibrary) {
  await OBR.scene.setMetadata({ [SCENE_LIBRARY_KEY]: nextLibrary });
  library = nextLibrary;
  await rebuildContextMenus();
  render();
}

function renderLibrary() {
  const container = $("#libraryList");
  $("#libraryCount").textContent = String(library.length);
  container.innerHTML = "";

  if (library.length === 0) {
    container.innerHTML = '<p class="subtle small">Nenhuma transformação cadastrada.</p>';
    return;
  }

  for (const transformation of library) {
    const row = document.createElement("div");
    row.className = "library-item";

    const info = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = transformation.name;
    const detail = document.createElement("span");
    detail.textContent = `Token: ${transformation.alternateToken.name} · Efeito: ${transformation.effect.name}`;
    info.append(name, detail);

    const remove = document.createElement("button");
    remove.className = "delete-button";
    remove.textContent = "Excluir";
    remove.addEventListener("click", () => deleteTransformation(transformation.id));

    row.append(info, remove);
    container.append(row);
  }
}

function renderAssignmentOptions() {
  const container = $("#assignList");
  container.innerHTML = "";

  if (library.length === 0) {
    container.innerHTML = '<p class="subtle small">Cadastre uma transformação primeiro.</p>';
    return;
  }

  for (const transformation of library) {
    const label = document.createElement("label");
    label.className = "assign-option";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = transformation.id;
    checkbox.className = "transformation-choice";

    const text = document.createElement("span");
    text.textContent = transformation.name;

    label.append(checkbox, text);
    container.append(label);
  }
}

async function renderSelectionInfo() {
  const selection = await OBR.player.getSelection();
  const ids = selection || [];
  if (ids.length === 0) {
    $("#selectionInfo").textContent = "Selecione um ou mais tokens no mapa.";
    return;
  }

  const items = await OBR.scene.items.getItems(ids);
  const characters = items.filter((item) => item.layer === "CHARACTER" && item.type === "IMAGE");
  $("#selectionInfo").textContent =
    `${characters.length} token(s) de personagem selecionado(s). ` +
    (characters.length === 0 ? "Selecione imagens na camada CHARACTER." : "");
}

function render() {
  renderLibrary();
  renderAssignmentOptions();
  renderSelectionInfo().catch(() => {});
}


async function chooseAsset() {
  console.log("Abrindo biblioteca do Owlbear...");

  // Não enviar uma busca vazia.
  const results = await OBR.assets.downloadImages(false);

  console.log("Arquivos selecionados:", results);

  if (!Array.isArray(results) || results.length === 0) {
    return null;
  }

  const asset = results[0];

  if (!asset?.image?.url) {
    throw new Error("O arquivo selecionado não possui uma imagem válida.");
  }

  return {
    name: asset.name || "Imagem sem nome",
    image: asset.image,
    grid: asset.grid || {
      dpi: 1,
      offset: { x: 0, y: 0 }
    },
    scale: asset.scale || { x: 1, y: 1 }
  };
}


$("#chooseToken").addEventListener("click", async () => {
  try {
    const asset = await chooseAsset();

    if (!asset) {
      setStatus("Nenhum token foi selecionado.");
      return;
    }

    selectedAlternateToken = asset;
    $("#tokenAssetName").textContent = asset.name;

    setStatus(`Token selecionado: ${asset.name}`);
  } catch (error) {
    console.error("Erro ao escolher token:", error);
    setStatus(`Erro ao escolher token: ${error?.message || String(error)}`);
  }
});

$("#chooseEffect").addEventListener("click", async () => {
  try {
    const asset = await chooseAsset();

    if (!asset) {
      setStatus("Nenhum efeito foi selecionado.");
      return;
    }

    selectedEffect = asset;
    $("#effectAssetName").textContent = asset.name;

    setStatus(`Efeito selecionado: ${asset.name}`);
  } catch (error) {
    console.error("Erro ao escolher efeito:", error);
    setStatus(`Erro ao escolher efeito: ${error?.message || String(error)}`);
  }
});

$("#saveTransformation").addEventListener("click", async () => {
  try {
    if (role !== "GM") {
      setStatus("Somente o mestre pode editar a biblioteca.");
      return;
    }

    const name = $("#transformationName").value.trim();
    if (!name) {
      setStatus("Dê um nome à transformação.");
      return;
    }
    if (!selectedAlternateToken || !selectedEffect) {
      setStatus("Selecione o token alternativo e o GIF de efeito.");
      return;
    }

    const transformation = {
      id: crypto.randomUUID(),
      name,
      alternateToken: selectedAlternateToken,
      effect: selectedEffect
    };

    await saveLibrary([...library, transformation]);

    $("#transformationName").value = "";
    selectedAlternateToken = null;
    selectedEffect = null;
    $("#tokenAssetName").textContent = "Nenhuma imagem selecionada";
    $("#effectAssetName").textContent = "Nenhum GIF selecionado";
    setStatus(`Transformação "${name}" salva nesta cena.`);
  } catch (error) {
    console.error(error);
    setStatus(`Erro ao salvar: ${error.message}`);
  }
});

$("#assignTransformations").addEventListener("click", async () => {
  try {
    if (role !== "GM") {
      setStatus("Somente o mestre pode configurar tokens.");
      return;
    }

    const selection = await OBR.player.getSelection();
    if (!selection?.length) {
      setStatus("Selecione pelo menos um token no mapa.");
      return;
    }

    const chosen = [...document.querySelectorAll(".transformation-choice:checked")]
      .map((checkbox) => checkbox.value);

    if (chosen.length === 0) {
      setStatus("Marque pelo menos uma transformação para vincular.");
      return;
    }

    const selectedItems = await OBR.scene.items.getItems(selection);
    const characterIds = selectedItems
      .filter((item) => item.layer === "CHARACTER" && item.type === "IMAGE")
      .map((item) => item.id);

    if (characterIds.length === 0) {
      setStatus("A seleção não contém tokens na camada CHARACTER.");
      return;
    }

    await OBR.scene.items.updateItems(characterIds, (items) => {
      for (const item of items) {
        item.metadata ||= {};

        // Remove os vínculos antigos desta extensão, sem tocar em dados de outras extensões.
        for (const key of Object.keys(item.metadata)) {
          if (key.startsWith(ALLOW_PREFIX)) delete item.metadata[key];
        }

        for (const transformationId of chosen) {
          item.metadata[`${ALLOW_PREFIX}${transformationId}`] = true;
        }

        const current = item.metadata[TOKEN_DATA_KEY] || {};
        item.metadata[TOKEN_DATA_KEY] = {
          ...current,
          activeTransformationId: null,
          transitioning: false,
          original: null,
          overlayId: null
        };
      }
    });

    setStatus(`${characterIds.length} token(s) configurado(s).`);
  } catch (error) {
    console.error(error);
    setStatus(`Erro ao vincular: ${error.message}`);
  }
});

async function deleteTransformation(transformationId) {
  if (role !== "GM") return;

  const allItems = await OBR.scene.items.getItems();
  const inUse = allItems.some((item) =>
    item.metadata?.[`${ALLOW_PREFIX}${transformationId}`] === true ||
    item.metadata?.[TOKEN_DATA_KEY]?.activeTransformationId === transformationId
  );

  if (inUse) {
    setStatus("Essa transformação está vinculada a um token. Remova o vínculo antes de excluí-la.");
    return;
  }

  const target = library.find((entry) => entry.id === transformationId);
  if (!target || !window.confirm(`Excluir "${target.name}" da biblioteca desta cena?`)) return;

  await saveLibrary(library.filter((entry) => entry.id !== transformationId));
  setStatus(`"${target.name}" removida da biblioteca.`);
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
    filters.push({
      key: tokenPath,
      value: transformationId
    });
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

  return {
    permissions: ["UPDATE"],
    every: filters
  };
}


async function rebuildContextMenus() {
  // Os menus e as animações são gerenciados por background.js.
}

async function refreshAll() {
  library = await getLibrary();
  await rebuildContextMenus();
  render();
}

OBR.onReady(async () => {
  try {
    role = await OBR.player.getRole();
    $("#connection").textContent = "Conectado ao Owlbear Rodeo.";
    if (role === "GM") {
      $("#gmPanel").hidden = false;
      $("#playerPanel").hidden = true;
    } else {
      $("#gmPanel").hidden = true;
      $("#playerPanel").hidden = false;
    }

    await refreshAll();

    OBR.scene.onMetadataChange(() => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => refreshAll().catch(console.error), 120);
    });

    OBR.player.onChange(() => {
      renderSelectionInfo().catch(() => {});
    });

    OBR.scene.onReadyChange((ready) => {
      if (ready) refreshAll().catch(console.error);
    });

    setStatus(role === "GM"
      ? "Mestre: crie modelos e vincule-os aos tokens selecionados."
      : "Selecione um token configurado e use o botão direito.");
  } catch (error) {
    console.error(error);
    $("#connection").textContent = "Não foi possível conectar ao Owlbear Rodeo.";
    setStatus(error.message);
  }
});
