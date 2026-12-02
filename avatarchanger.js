// client side avatar changer, refresh scene to apply, 
(async () => {
    const key = "__restoreAvatar";
    if (window[key]) {
        console.info("Blip swap is already installed. Run __restoreAvatar() to remove it.");
        return;
    }

    const chunk = performance.getEntriesByType("resource").find(entry =>
        new URL(entry.name).pathname.endsWith("/WarsLib-DxOaa24J.js")
    );
    if (!chunk) throw new Error("Please be in the lobby.");
    const { WarsGame, Avatar } = await import(chunk.name);

    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".glb";
    const button = document.createElement("button");
    button.textContent = "Choose model.glb";
    Object.assign(button.style, {
        position: "fixed", top: "12px", left: "12px", zIndex: "2147483647",
        padding: "10px", background: "white", color: "black",
    });
    button.onclick = () => picker.click();
    const model = new Promise(resolve => {
        picker.onchange = () => {
            if (!picker.files.length) return;
            button.remove();
            resolve(picker.files[0].arrayBuffer());
        };
    });
    document.body.append(button);
    const bytes = await model;

    const restore = [];
    const managers = new WeakSet();
    let enabled = true;

    function hook(manager) {
        if (!manager || managers.has(manager)) return;
        managers.add(manager);
        const original = manager.instantiateGlb;
        manager.instantiateGlb = async function (...args) {
            const avatar = await original.apply(this, args);
            if (!enabled || args[5] !== Avatar || args[6] !== this.gameState.currentPlayer?.uid) {
                return avatar;
            }

            const root = avatar.getObject();
            try {
                const { scene: blip } = await this.webPlayer.gltfLoader.parseAsync(bytes.slice(0), "");
                if (!enabled || !root.parent) return avatar;

                const meshes = [];
                root.traverse(child => {
                    if (child !== root && child.isMesh) meshes.push([child, child.visible]);
                });
                root.add(blip);
                for (const [mesh] of meshes) mesh.visible = false;
                restore.push(() => {
                    root.remove(blip);
                    for (const [mesh, visible] of meshes) mesh.visible = visible;
                });
            } catch (error) {
                console.warn("Could not display. The original avatar is still active.", error);
            }
            return avatar;
        };
        restore.push(() => { delete manager.instantiateGlb; });
    }

    for (const method of ["loadSelectScene", "loadLobbyScene", "loadGameShowScene"]) {
        const original = WarsGame.prototype[method];
        if (typeof original !== "function") continue;
        WarsGame.prototype[method] = function (...args) {
            hook(this.sceneManager);
            return original.apply(this, args);
        };
        restore.push(() => { WarsGame.prototype[method] = original; });
    }

    window[key] = () => {
        enabled = false;
        for (const undo of restore.reverse()) undo();
        delete window[key];
    };
    console.info("Swap installed. Change scenes to respawn your avatar.");
})().catch(console.error);
