(async () => {
    if (window.lastShowAvatarSync) return console.info("Avatar sync is already installed.");
    const address = prompt("Paste the Cloudflare tunnel URL");
    if (!address) return;
    const key = prompt("Paste the relay pairing key");
    if (!key) return;

    const endpoint = new URL(address);
    if (endpoint.protocol === "https:") endpoint.protocol = "wss:";
    if (endpoint.protocol === "http:" && ["localhost", "127.0.0.1"].includes(endpoint.hostname)) {
        endpoint.protocol = "ws:";
    }
    if (endpoint.protocol !== "wss:" &&
        !(endpoint.protocol === "ws:" && ["localhost", "127.0.0.1"].includes(endpoint.hostname))) {
        throw new Error("Use the HTTPS or WSS Cloudflare tunnel URL.");
    }
    if (endpoint.username || endpoint.password) throw new Error("Use a URL without credentials.");
    endpoint.pathname = "/sync";
    endpoint.search = "";
    endpoint.hash = "";

    const chunk = performance.getEntriesByType("resource").find(entry =>
        /\/WarsLib-[\w-]+\.js$/.test(new URL(entry.name).pathname)
    );
    if (!chunk) throw new Error("Select the Last Show Activity frame and open the game first.");
    const { WarsGame } = await import(chunk.name);
    let game;
    let socket;
    const assets = new Map();
    const requested = new Set();
    const failed = new Set();
    let selected = new Map();
    let attached = new Map();
    let pending = new Map();
    let closed = false;
    let choice = null;
    let catalog = [];
    let joined = false;
    let connectionEpoch = 0;

    function restore(root) {
        const item = attached.get(root);
        if (!item) return;
        root.remove(item.model);
        for (const [mesh, visible] of item.meshes) mesh.visible = visible;
        const geometries = new Set();
        const materials = new Set();
        const textures = new Set();
        item.model.traverse(child => {
            if (child.geometry) geometries.add(child.geometry);
            for (const material of [].concat(child.material || [])) {
                materials.add(material);
                for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
            }
        });
        for (const resource of [...geometries, ...materials, ...textures]) resource.dispose();
        attached.delete(root);
    }

    function syncScene() {
        const manager = game?.sceneManager;
        const loader = manager?.webPlayer?.gltfLoader;
        const desired = new Set();
        if (loader) {
            for (const [uid, avatar] of manager.players ?? []) {
                const root = avatar.getObject?.();
                const id = selected.get(uid);
                if (!id || !root?.parent) continue;
                if (attached.get(root)?.id !== id) restore(root);
                const bytes = assets.get(id);
                if (!bytes) {
                    if (!requested.has(id) && !failed.has(id) && socket?.readyState === WebSocket.OPEN) {
                        requested.add(id);
                        socket.send(JSON.stringify({ type: "model", id }));
                    }
                    continue;
                }
                desired.add(root);
                if (attached.has(root) || pending.has(root)) continue;
                const attempt = { epoch: connectionEpoch };
                pending.set(root, attempt);
                loader.parseAsync(bytes.slice(0), "").then(({ scene }) => {
                    const current = game?.sceneManager;
                    if (closed || current !== manager || attempt.epoch !== connectionEpoch ||
                        selected.get(uid) !== id || current.players.get(uid)?.getObject() !== root || !root.parent) return;
                    const meshes = [];
                    root.traverse(child => {
                        if (child !== root && child.isMesh) meshes.push([child, child.visible]);
                    });
                    root.add(scene);
                    for (const [mesh] of meshes) mesh.visible = false;
                    attached.set(root, { model: scene, meshes, id });
                }).catch(error => {
                    console.warn("Replacement model could not load.", error);
                }).finally(() => pending.delete(root));
            }
        }
        for (const root of attached.keys()) if (!desired.has(root)) restore(root);
    }

    function updateChoice() {
        if (joined && socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "set", id: choice }));
        }
    }

    function connect() {
        const uid = game?.gameState?.currentPlayer?.uid;
        if (!uid || socket || closed) return;
        socket = new WebSocket(endpoint);
        socket.binaryType = "arraybuffer";
        socket.onopen = () => socket.send(JSON.stringify({ type: "join", key, uid }));
        socket.onmessage = ({ data }) => {
            if (typeof data !== "string") {
                const packet = new Uint8Array(data);
                const end = packet.indexOf(0);
                if (end < 1 || end > 80) return;
                const id = new TextDecoder().decode(packet.subarray(0, end));
                if (!requested.delete(id)) return;
                assets.set(id, data.slice(end + 1));
                syncScene();
                return;
            }
            const message = JSON.parse(data);
            if (message.type === "model-error") {
                requested.delete(message.id);
                failed.add(message.id);
                console.warn("Relay could not load model:", message.id);
                return;
            }
            if (message.type === "catalog") {
                catalog = message.models;
                picker.replaceChildren(new Option("Default avatar", ""), ...catalog.map(id => new Option(id, id)));
                picker.value = choice ?? "";
                picker.disabled = false;
                joined = true;
                updateChoice();
                return;
            }
            if (message.type !== "state") return;
            selected = new Map(message.choices);
            syncScene();
        };
        socket.onerror = () => console.warn("Relay connection failed. Check the tunnel URL and the Activity’s Console for a CORS error or soemthing.");
        socket.onclose = event => {
            joined = false;
            picker.disabled = true;
            requested.clear();
            failed.clear();
            assets.clear();
            connectionEpoch++;
            selected.clear();
            syncScene();
            if (!closed) console.info("Avatar sync disconnected.", event.reason, "Run lastShowAvatarSync.reconnect() to retry.");
        };
    }

    const undo = [];
    for (const name of ["loadSelectScene", "loadLobbyScene", "loadGameShowScene"]) {
        const original = WarsGame.prototype[name];
        if (typeof original !== "function") continue;
        const wrapped = function (...args) {
            game = this;
            connect();
            return original.apply(this, args);
        };
        WarsGame.prototype[name] = wrapped;
        undo.push(() => {
            if (WarsGame.prototype[name] === wrapped) WarsGame.prototype[name] = original;
        });
    }
    if (!undo.length) throw new Error("The current Last Show build has different scene hooks.");
    const timer = setInterval(() => {
        connect();
        syncScene();
    }, 500);

    const picker = document.createElement("select");
    picker.setAttribute("aria-label", "Shared avatar model");
    picker.append(new Option("Waiting for avatar relay…", ""));
    picker.disabled = true;
    Object.assign(picker.style, {
        position: "fixed", top: "12px", left: "12px", zIndex: "2147483647",
    });
    function selectModel(id) {
        if (id !== null && !catalog.includes(id)) throw new Error("Model is not in the relay catalog.");
        choice = id;
        picker.value = id ?? "";
        updateChoice();
    }
    picker.onchange = () => selectModel(picker.value || null);
    document.body.append(picker);

    window.lastShowAvatarSync = {
        models: () => [...catalog],
        select: selectModel,
        reconnect() {
            if (socket && socket.readyState !== WebSocket.CLOSED) return;
            socket = undefined;
            connect();
        },
        stop() {
            closed = true;
            clearInterval(timer);
            picker.remove();
            socket?.close();
            selected.clear();
            for (const root of attached.keys()) restore(root);
            for (const unhook of undo) unhook();
            delete window.lastShowAvatarSync;
        },
    };
    console.info("Avatar sync installed. Change scenes once to connect.");
})().catch(console.error);
