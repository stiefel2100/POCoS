console.log("Canvas geladen");
// =========================
// Canvas Setup
// =========================

let codeAlreadyRun = false;
let canvas, ctx;
let isPaused = false;
let waitTimer = 0;
let currentCode = "";
let animationId = null;
let objects = {};
let deadObjects = {};
let currentLine = 0;
let errors = [];
let logicalWidth = 800;
let logicalHeight = 600;
let selectedObject = null;
let originalObjectAttrs = null;
let dragOffsetX = 0;
let dragOffsetY = 0;
let isDragging = false;
let dragObject = null;
let dragMode = null;
let groups = {};
let selectedGroup = null;
let rememberedSelectedObjectName = null;
let objectCardObjectName = null;
// "move" | "start" | "end"


const methods = {
    //Bewegung
    wandern(obj, params){

        // ✅ GRUPPE
        if(groups[obj.name]){
            const g = groups[obj.name];
            g.vx = params[0] || 0;
            g.vy_move = params[1] || 0;
            return;
        }

        // ✅ EINZELOBJEKT
        obj.vx = params[0] || 0;
        obj.vy_move = params[1] || 0;
    },
    WandernBeenden(obj){
        obj.vx = 0;
        obj.vy_move = 0;
    },

    verschieben(obj, params){

        const dx = params[0] || 0;
        const dy = params[1] || 0;

        // ✅ GRUPPE
        if (groups[obj.name]) {

            const g = groups[obj.name];

            for (let name of g.members) {
                const o = objects[name];
                if (!o) continue;

                o.x += dx;
                o.y += dy;
            }

            return;
        }

        // ✅ EINZELOBJEKT
        obj.x += dx;
        obj.y += dy;
    },

    fallen(obj, params){

        const hasGround = params.length > 0;
        const gForce = 600;

        // ✅ GRUPPE
        if(groups[obj.name]){
            const g = groups[obj.name];

            g.vy = 0;
            g.gravity = gForce;

            if(hasGround){
                g.ground = params[0];
            } else {
                delete g.ground;   // ✅ kein Boden → endlos fallen
            }

            return;
        }

        // ✅ EINZELOBJEKT
        obj.vy = 0;
        obj.gravity = gForce;

        if(hasGround){

            const groundY = params[0];

            if(obj.type === "Kreis"){
                obj.ground = groundY - obj.radius;
            }
            else if(obj.hoehe){
                obj.ground = groundY - obj.hoehe / 2;
            }
            else{
                obj.ground = groundY;
            }

        } else {
            delete obj.ground;   // ✅ frei fallen
        }
    },


    FallenBeenden(obj){
        obj.gravity = 0;
        obj.vy = 0;
    },

    huepfen(obj, params){
// ✅ PRO-LEVEL: Gruppe als EIN Körper behandeln
        if(groups[obj.name]){

            const g = groups[obj.name];
            const groundY = params[0] || logicalHeight;

            g.vy = 0;
            g.gravity = 400;
            g.ground = groundY;

            g.initialJump = 250;
            g.bounce = 0.9;

            return; // ✅ GANZ WICHTIG!
        }
        const groundY = params[0] || logicalHeight;

        obj.vy = 0;
        obj.gravity = 400;

        // ✅ Boden explizit setzen
        if(obj.type === "Kreis"){
            obj.ground = groundY - obj.radius;
        }
        else if(obj.hoehe){
            obj.ground = groundY - obj.hoehe / 2;
        }
        else{
            obj.ground = groundY;
        }

        obj.initialJump = 250;   // ✅ feste Startenergie
        obj.bounce = 0.9;
    },



    huepfenBeenden(obj){
        obj.gravity = 0;
    },

    stoppen(obj){
        obj.vx = 0;
        obj.vy = 0;
        obj.vy_move = 0;
    },

    setzeZeichenflaeche(obj, params){

        const w = params[0] || 800;
        const h = params[1] || 600;

        logicalWidth = w;
        logicalHeight = h;

        const dpr = window.devicePixelRatio || 1;

        // Canvas
        canvas.width = w * dpr;
        canvas.height = h * dpr;

        canvas.style.width = w + "px";
        canvas.style.height = h + "px";

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Lineale
        const top = document.getElementById("rulerTop");
        const left = document.getElementById("rulerLeft");

        top.width = w * dpr;
        top.style.width = w + "px";

        left.height = h * dpr;
        left.style.height = h + "px";

        drawRulers();
    },

    ausblenden(obj) {
        obj.visible = false;
    },

    einblenden(obj) {
        obj.visible = true;
    },

     einbinden(obj, params) {

         const name = (params[0] || "")
             .toString()
             .replace(/['"]/g, "")
             .trim();

        // ✅ verhindert: Gruppe enthält sich selbst
        if (name === obj.name) {
            addError(currentLine, "Gruppe kann sich nicht selbst enthalten");
            return;
        }
        if (!groups[obj.name]) {
            addError(currentLine, "Gruppe existiert nicht");
            return;
        }

        if (!objects[name] && !groups[name]) {
            addError(currentLine, "Element '" + name + "' existiert nicht");
            return;
        }

         if (!groups[obj.name].members.includes(name)) {
             groups[obj.name].members.push(name);
         }
    },

    nachVorne(obj){
        obj.z += 1;
    },

    nachHinten(obj){
        obj.z -= 1;
    },

    inDenVordergrund(obj){
        obj.z = 1000;
    },

    inDenHintergrund(obj){
        obj.z = -1000;
    },

    entfernen(obj, params) {

        const name = (params[0] || "")
            .toString()
            .replace(/['"]/g, "")   // ✅ NEU: Quotes entfernen
            .trim();

        if (!groups[obj.name]) {
            addError(currentLine, "Gruppe existiert nicht");
            return;
        }

        // ✅ OPTIONAL: prüfen ob Objekt überhaupt in der Gruppe ist
        if (!groups[obj.name].members.includes(name)) {
            addError(currentLine, `Objekt '${name}' ist nicht in der Gruppe`);
            return;
        }

        console.log("ENTFERNEN:", name);
        console.log("VORHER:", groups[obj.name].members);

        groups[obj.name].members =
            groups[obj.name].members.filter(n =>
                n.toString().replace(/['"]/g, "").trim() !== name
            );
        // ✅ sofort Physik resetten
        if(objects[name]){
            objects[name].vx = 0;
            objects[name].vy_move = 0;

            objects[name].vy = 0;
            objects[name].gravity = 0;

        }

        console.log("NACHHER:", groups[obj.name].members);
    },

    drehen(obj, params){
        const grad = params[0] || 0;

        if(groups[obj.name]){
            groups[obj.name]._winkel = -grad;
            return;
        }

        obj.winkel -= grad;
    },

    DrehpunktSetzen(obj, params){

        if(groups[obj.name]){
            const g = groups[obj.name];

            g.pivotX = params[0];
            g.pivotY = params[1];
            return;
        }

        obj.pivotX = params[0];
        obj.pivotY = params[1];
    },

    rotieren(obj, params) {
        const speed = params[0] || 0;

        if (groups[obj.name]) {
            groups[obj.name]._rotSpeed = speed;
            return;
        }
        if (objects[obj.name]) {
            objects[obj.name].rotSpeed = speed;
            return;
        }
    },
    RotationBeenden(obj){
        if(groups[obj.name]){
            groups[obj.name]._rotSpeed = 0;
        }
        obj.rotSpeed = 0;
    }
};



function addError(line, message){
    errors.push({
        line: line,
        message: message
    });

    console.error("Zeile " + (line+1) + ": " + message);
}


window.addEventListener("DOMContentLoaded", function() {

    canvas = document.getElementById("mainCanvas");

    if (!canvas) return;

    ctx = canvas.getContext("2d");

    const dpr = window.devicePixelRatio || 1;
    const top = document.getElementById("rulerTop");
    const left = document.getElementById("rulerLeft");


// ✅ EINMALIG
    top.width = logicalWidth * dpr;
    top.height = 20 * dpr;

    left.width = 30 * dpr;
    left.height = logicalHeight * dpr;

    logicalWidth = 800;
    logicalHeight = 600;

// ✅ echte interne Größe setzen
    canvas.width = logicalWidth * dpr;
    canvas.height = logicalHeight * dpr;

// ✅ sichtbare Größe
    canvas.style.width = logicalWidth + "px";
    canvas.style.height = logicalHeight + "px";

// ✅ skalieren
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);



// zuerst leeren
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);  // Reset Transform
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();


// dann Lineale zeichnen
    drawRulers();
    alignRulers();
    drawObjects();

   // Objekte mit Maus ziehen
    canvas.addEventListener("mousedown", onMouseDown);
    canvas.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseleave", onMouseUp);
    window.addEventListener("mouseup", onMouseUp);

// ✅ NEU: Klick im CanvasWrapper (aber NICHT auf Canvas)
    const wrapper = document.getElementById("canvasWrapper");

    if (wrapper) {
        wrapper.addEventListener("mousedown", function(e) {

            // ✅ Wenn Klick direkt auf Canvas → NICHT hier
            if (e.target.closest("#mainCanvas")) return;

            // ✅ alles andere im rechten Bereich → Auswahl aufheben
            selectedObject = null;
            selectedGroup = null;
            originalObjectAttrs = null;
            dragObject = null;
            isDragging = false;

            drawObjects();

    // ✅ Objektkarte verstecken
            const card = document.getElementById("object-card");
            if (card) {
                card.style.display = "none";
                objectCardObjectName = null;
            }
            hideChangeTooltip();
            });
    }

});


// =========================
// Hilfsfunktion
// =========================
function isOutside(obj){

    const w = logicalWidth;
    const h = logicalHeight;

    if(obj.x !== undefined){
        return obj.x > w || obj.y > h || obj.x < 0 || obj.y < 0;
    }

    return false;
}

function getLineEndpoints(obj) {

    const rad = obj.winkel * Math.PI / 180;

    const dx = Math.cos(rad) * obj.laenge / 2;
    const dy = Math.sin(rad) * obj.laenge / 2;

    return {
        xA: obj.x - dx,
        yA: obj.y - dy,
        xE: obj.x + dx,
        yE: obj.y + dy
    };
}

function updateGruppeCardVisibility() {

    const card = document.getElementById("gruppe-card");
    if (!card) return;

    // ✅ gibt es mindestens eine Gruppe?
    const hasGroup = Object.keys(groups).length > 0;

    card.style.display = hasGroup ? "block" : "none";
}
//------------------------
// Objekt auswählen
//_------------------------
function getObjectAt(x, y){

    const list = Object.values(objects)
        .sort((a, b) => (b.z || 0) - (a.z || 0)); // vorne zuerst

    for(let obj of list) {

        if (obj.type === "Rechteck" || obj.type === "Ellipse") {



            const left = obj.x - obj.breite/2;
            const top  = obj.y - obj.hoehe/2;

            const right = left + obj.breite;
            const bottom = top + obj.hoehe;

            if (x >= left && x <= right &&
                y >= top && y <= bottom) {
                return obj;
            }
        }
         else if (obj.type === "Kreis") {
            const dx = x - obj.x;
            const dy = y - obj.y;
            if (Math.sqrt(dx * dx + dy * dy) <= obj.radius) {
                return obj;
            }
        }


        else if (obj.type === "Dreieck") {

            const b = obj.breite;
            const h = obj.hoehe !== undefined ? obj.hoehe : b;

            const minX = obj.x - b / 2;
            const maxX = obj.x + b / 2;

            const minY = obj.y - h / 2;
            const maxY = obj.y + h / 2;

            if (x >= minX && x <= maxX &&
                y >= minY && y <= maxY) {
                return obj;
            }
        }

        else if (obj.type === "Linie") {

            // ✅ Endpunkte bevorzugen (großzügigerer Fang-Bereich)
            const ep = getLineEndpoints(obj);
            if (Math.hypot(x - ep.xA, y - ep.yA) < 12 || Math.hypot(x - ep.xE, y - ep.yE) < 12) {
                return obj;
            }

            const rad = -obj.winkel * Math.PI / 180;
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);

            const dx = x - obj.x;
            const dy = y - obj.y;

            const lx = dx * cos - dy * sin;
            const ly = dx * sin + dy * cos;

            if (Math.abs(ly) < 8 && Math.abs(lx) < obj.laenge / 2) {
                return obj;
            }
        }
    }

    return null;
}

// Maus-Handling down
function onMouseDown(e){
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    const x = (e.clientX - rect.left);
    const y = (e.clientY - rect.top);

    // ✅ Priorität: Endpunkte der bereits selektierten Linie ("nach vorne setzen")
    if (selectedObject && selectedObject.type === "Linie") {
        const ep = getLineEndpoints(selectedObject);
        const distA = Math.hypot(x - ep.xA, y - ep.yA);
        const distE = Math.hypot(x - ep.xE, y - ep.yE);
        const handleHitRadius = 15; // Großzügiger Radius für selektierte Objekte

        if (distA < handleHitRadius || distE < handleHitRadius) {
            dragObject = selectedObject;
            dragMode = (distA <= distE) ? "start" : "end";
            dragOffsetX = x - dragObject.x;
            dragOffsetY = y - dragObject.y;
            isDragging = true;
            dragObject.vx = 0;
            dragObject.vy = 0;
            dragObject.vy_move = 0;
            dragObject.gravity = 0;
            dragObject._lastMouseX = x;
            dragObject._lastMouseY = y;
            saveOriginalObjectAttrs(dragObject);
            updateObjectCard(dragObject);
            return;
        }
    }

    const obj = getObjectAt(x, y);

    if (!obj) {
        isDragging = false;
        dragObject = null;

        // ✅ NEU: Selektion aufheben
        selectedObject = null;
        selectedGroup = null;
        originalObjectAttrs = null;

        drawObjects(); // sofort visuell aktualisieren
        return;
    }

    dragOffsetX = x - obj.x;
    dragOffsetY = y - obj.y;

    dragMode = null;

      if (obj && obj.type === "Linie") {

        const ep = getLineEndpoints(obj);

        const distA = Math.hypot(x - ep.xA, y - ep.yA);
        const distE = Math.hypot(x - ep.xE, y - ep.yE);
        const handleHitRadius = 12;

        if (distA < handleHitRadius) {
            dragMode = "start";
        }
        else if (distE < handleHitRadius) {
            dragMode = "end";
        }
        else {
            dragMode = "move";
        }
    }

    if(obj){
         if (!dragMode) {
                dragMode = "move";
            }

            obj.vx = 0;
        obj.vy = 0;
        obj.vy_move = 0;
        obj.gravity = 0;
        isDragging = true;
        dragObject = obj;          // ✅ NEU (wichtig!)
        selectedObject = obj;
        selectedGroup = null;
        saveOriginalObjectAttrs(obj);
        obj._lastMouseX = x;
        obj._lastMouseY = y;

// ✅ prüfen ob Objekt in einer Gruppe ist
        for(let gName in groups){
            if(groups[gName].members.includes(obj.name)){
                selectedGroup = groups[gName];
                break;
            }
        }


        updateObjectCard(obj);
    }
    else {
        isDragging = false;
        dragObject = null;
        selectedObject = null;
        selectedGroup = null;
        originalObjectAttrs = null;
    }
}
//Maus-Handling move
function onMouseMove(e){

    if(!isDragging || !dragObject) return;

    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    const x = (e.clientX - rect.left);
    const y = (e.clientY - rect.top);

    const obj = dragObject;   // ✅ zuerst definieren

    const nx = x - dragOffsetX;
    const ny = y - dragOffsetY;

// ✅ WENN GRUPPE → ALLE BEWEGEN
    if(selectedGroup){

        const dx = x - (obj._lastMouseX ?? x);
        const dy = y - (obj._lastMouseY ?? y);

        for(let name of selectedGroup.members){
            const o = objects[name];
            if(!o) continue;

            o.x += dx;
            o.y += dy;
        }

        obj._lastMouseX = x;
        obj._lastMouseY = y;

        updateObjectCard(obj);
        drawObjects();
        return;
    }
    if (obj.type === "Linie") {

        const ep = getLineEndpoints(obj);

        if (dragMode === "start") {

            const dx = ep.xE - x;
            const dy = ep.yE - y;

            obj.laenge = Math.hypot(dx, dy);
            obj.winkel = Math.atan2(dy, dx) * 180 / Math.PI;

            obj.x = (x + ep.xE) / 2;
            obj.y = (y + ep.yE) / 2;
        }
        else if (dragMode === "end") {

            const dx = x - ep.xA;
            const dy = y - ep.yA;

            obj.laenge = Math.hypot(dx, dy);
            obj.winkel = Math.atan2(dy, dx) * 180 / Math.PI;

            obj.x = (ep.xA + x) / 2;
            obj.y = (ep.yA + y) / 2;
        }
        else {
            // ✅ MOVE → ganze Linie verschieben
            obj.x = nx;
            obj.y = ny;
        }
    }
    else {
        if(obj.x !== undefined){
            if (
                obj.type === "Rechteck" ||
                obj.type === "Ellipse" ||
                obj.type === "Dreieck" ||
                obj.type === "Kreis"
            ) {
                obj.x = nx;
                obj.y = ny;

                obj._topLeftX = obj.x - (obj.breite || 0) / 2;
                obj._topLeftY = obj.y - (obj.hoehe || obj.breite || 0) / 2;
            }
        }
    }

    selectedObject = obj;
    updateObjectCard(obj);
    drawObjects();
}

// Maus-Handling up
function onMouseUp(){
    // Wenn nach Loslassen der Maustaste noch ein Objekt oder eine Gruppe
    // ausgewählt ist, soll die Objektkarte sichtbar bleiben. Nur ausblenden,
    // wenn nichts ausgewählt ist (z.B. Klick außerhalb der Zeichenfläche).
    if (!selectedObject && !selectedGroup) {
        const card = document.getElementById("object-card");
        if (card) {
            card.style.display = "none";
        }
        hideChangeTooltip();
        objectCardObjectName = null;
        originalObjectAttrs = null;
    }
    if(dragObject){
        delete dragObject._lastMouseX;
        delete dragObject._lastMouseY;
    }
    canvas.style.cursor = "default";
    isDragging = false;
    dragObject = null;
    // ✅ Drag wirklich beenden
    dragOffsetX = 0;
    dragOffsetY = 0;
    dragMode = null;


}

function getObjectAttrValue(obj, key) {
    // Hilfsfunktion, um den Wert eines Attributes für ein Objekt zu berechnen
    // (Berücksichtigt die spezielle Logik für verschiedene Objekttypen)
    
    // Linie: berechnete Endpunkte
    if (obj.type === "Linie") {
        if (key === "xA" || key === "yA" || key === "xE" || key === "yE") {
            const ep = getLineEndpoints(obj);
            if (key === "xA") return ep.xA;
            if (key === "yA") return ep.yA;
            if (key === "xE") return ep.xE;
            if (key === "yE") return ep.yE;
        }
        if (key === "x" || key === "y") {
            return undefined; // Mittelpunkt wird nicht angezeigt für Linie
        }
    }
    
    // Rechteck / Ellipse / Dreieck → oben links
    else if (obj.type === "Rechteck" || obj.type === "Ellipse" || obj.type === "Dreieck") {
        if (key === "x") {
            return obj.x - (obj.breite || 0) / 2;
        }
        else if (key === "y") {
            return obj.y - (obj.hoehe || obj.breite || 0) / 2;
        }
    }
    
    // Kreis → Mittelpunkt
    else if (obj.type === "Kreis") {
        if (key === "xM") {
            return obj.x;
        }
        else if (key === "yM") {
            return obj.y;
        }
        else if (key === "x" || key === "y") {
            return undefined; // x und y werden nicht angezeigt für Kreis
        }
    }
    
    // Standardfall: direkter Zugriff
    return obj[key];
}

let changeTooltip = null;

function ensureChangeTooltip() {
    if (!changeTooltip) {
        changeTooltip = document.createElement("div");
        changeTooltip.className = "object-card-tooltip";
        document.body.appendChild(changeTooltip);
    }
    return changeTooltip;
}

function showChangeTooltip(event, message) {
    const tooltip = ensureChangeTooltip();
    tooltip.textContent = message;
    tooltip.style.display = "block";
    const card = document.getElementById("object-card");
    if (card) {
        const rect = card.getBoundingClientRect();
        tooltip.style.left = `${rect.left + window.scrollX}px`;
        tooltip.style.top = `${rect.top + window.scrollY - tooltip.offsetHeight - 10}px`;
    } else {
        tooltip.style.left = `${event.pageX + 15}px`;
        tooltip.style.top = `${event.pageY - 10}px`;
    }
}

function hideChangeTooltip() {
    if (changeTooltip) changeTooltip.style.display = "none";
}

function highlightObjectCardLine(element) {
    element.classList.add("object-card-hover");
}

function unhighlightObjectCardLine(element) {
    element.classList.remove("object-card-hover");
}

const OBJECT_CARD_ATTRIBUTE_ORDER = {
    Rechteck: ["x", "y", "breite", "hoehe", "farbe", "winkel", "z"],
    Dreieck: ["x", "y", "breite", "hoehe", "versatz", "farbe", "winkel", "z"],
    Kreis: ["xM", "yM", "radius", "farbe", "winkel", "z"],
    Ellipse: ["x", "y", "breite", "hoehe", "farbe", "winkel", "z"],
    Linie: ["xA", "yA", "xE", "yE", "dicke", "farbe", "winkel", "z"]
};

function escapeObjectCardHtml(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/\"/g, "&quot;").replace(/'/g, "&#39;");
}

function getObjectCardEditorLines() {
    if (typeof editorLines !== "undefined") return editorLines.map(line => line.text);
    const editor = document.getElementById("codeEditor");
    if (editor) return editor.value.split("\n");
    return [];
}

function parseObjectCardLiteral(value) {
    const text = value.trim().replace(/;\s*$/, "").trim();
    if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(text)) return Number(text);
    if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(text)) return text;
    if ((text.startsWith("\"") && text.endsWith("\"")) ||
        (text.startsWith("'") && text.endsWith("'"))) {
        return text.slice(1, -1).replace(/\\([\\'\"])/g, "$1");
    }
    if (text === "true") return true;
    if (text === "false") return false;
    return undefined;
}

function getEditorObjectCardState(obj) {
    const source = (window.editorObjectDefaults && window.editorObjectDefaults[obj.name]) ||
        (window.editorObjectReferences && window.editorObjectReferences[obj.name]);
    const state = { ...(source || obj) };
    const escapedName = obj.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^(?:([A-Za-z_]\\w*)\\.)?${escapedName}\\.(\\w+)\\s*=\\s*(.*?)\\s*;?$`);
    const values = [];
    const lineEndpointValues = {};
    for (const rawLine of getObjectCardEditorLines()) {
        const line = rawLine.trim();
        if (!line || line.startsWith("//")) continue;
        const match = line.match(pattern);
        if (!match) continue;
        const value = parseObjectCardLiteral(match[3]);
        if (value !== undefined) values.push({ group: match[1] || null, property: match[2], value });
    }

    const colorNames = {
        rot: "red", gruen: "green", grün: "green", blau: "blue", gelb: "yellow",
        schwarz: "black", weiss: "white", weiß: "white", grau: "gray", braun: "brown",
        violett: "violet", lila: "purple", tuerkis: "turquoise", türkis: "turquoise",
        hellblau: "#add8e6", hellrot: "#ff9999", hellgruen: "#90ee90", hellbraun: "#d2b48c"
    };
    for (const { group, property, value } of values) {
        if (property === "ebene") state.z = value;
        else if (obj.type === "Linie" && ["xA", "yA", "xE", "yE"].includes(property)) {
            lineEndpointValues[property] = value;
            state[property] = value;
        }
        else if (property === "xM" && obj.type === "Kreis") state.x = value;
        else if (property === "yM" && obj.type === "Kreis") state.y = value;
        else if (!group && property === "x" && ["Rechteck", "Ellipse", "Dreieck"].includes(obj.type)) {
            state._topLeftX = value;
            state.x = value + (state.breite || 0) / 2;
        } else if (!group && property === "y" && ["Rechteck", "Ellipse", "Dreieck"].includes(obj.type)) {
            state._topLeftY = value;
            state.y = value + (state.hoehe || state.breite || 0) / 2;
        } else if (property === "farbe" && typeof value === "string") state.farbe = colorNames[value.toLowerCase()] || value;
        else state[property] = value;
    }
    if (obj.type === "Linie" && Object.keys(lineEndpointValues).length > 0) {
        const endpoints = getLineEndpoints(state);
        for (const key of ["xA", "yA", "xE", "yE"]) {
            if (lineEndpointValues[key] !== undefined) endpoints[key] = lineEndpointValues[key];
        }
        const dx = endpoints.xE - endpoints.xA;
        const dy = endpoints.yE - endpoints.yA;
        state.laenge = Math.hypot(dx, dy);
        state.winkel = Math.atan2(dy, dx) * 180 / Math.PI;
        state.x = (endpoints.xA + endpoints.xE) / 2;
        state.y = (endpoints.yA + endpoints.yE) / 2;
    }
    if (["Rechteck", "Ellipse", "Dreieck"].includes(obj.type) && state._topLeftX != null) {
        state.x = state._topLeftX + (state.breite || 0) / 2;
    }
    if (["Rechteck", "Ellipse", "Dreieck"].includes(obj.type) && state._topLeftY != null) {
        state.y = state._topLeftY + (state.hoehe || state.breite || 0) / 2;
    }
    return state;
}

function normalizeObjectCardValue(key, value) {
    if (typeof value === "number") return Math.round(value * 100) / 100;
    if (key !== "farbe" || typeof value !== "string") return value;
    const colors = {
        "#800080": "purple", red: "red", blue: "blue", green: "green", orange: "orange",
        yellow: "yellow", purple: "purple", black: "black", white: "white", gray: "gray",
        grey: "gray", brown: "brown", turquoise: "turquoise", violet: "violet",
        "#add8e6": "#add8e6", "#ff9999": "#ff9999", "#90ee90": "#90ee90", "#d2b48c": "#d2b48c"
    };
    const lower = value.toLowerCase();
    return colors[lower] || (typeof colorMap !== "undefined" ? colorMap[lower] : undefined) || lower;
}

function formatObjectCardValue(key, value) {
    if (key === "farbe" && typeof value === "string") {
        const colors = {
            "#800080": "lila", red: "rot", blue: "blau", green: "grün", orange: "orange",
            yellow: "gelb", purple: "lila", black: "schwarz", white: "weiß", gray: "grau",
            grey: "grau", brown: "braun", turquoise: "tuerkis", violet: "violett"
        };
        return colors[value.toLowerCase()] || value;
    }
    if (typeof value !== "number") return value;
    const ints = ["x", "y", "xM", "yM", "xA", "yA", "xE", "yE", "breite", "hoehe", "versatz", "radius", "dicke", "z"];
    return ints.includes(key) ? Math.round(value) : Math.round(value * 100) / 100;
}

function saveOriginalObjectAttrs(obj) {
    if (!obj) {
        originalObjectAttrs = null;
        return;
    }
    const source = window.editorObjectReferences && window.editorObjectReferences[obj.name];
    originalObjectAttrs = { ...(source || obj) };
}

function insertObjectCardLine(obj, attrLabel, displayValue) {
    const editor = document.getElementById("codeEditor");
    if (!editor) return;
    const lines = editor.value.split("\n");
    const codeAttr = attrLabel === "ebene" ? "ebene" :
        obj.type === "Kreis" && attrLabel === "xM" ? "x" :
        obj.type === "Kreis" && attrLabel === "yM" ? "y" : attrLabel;
    const groupName = typeof getGroupOfObject === "function" ? getGroupOfObject(obj.name) : null;
    const anchorName = groupName || obj.name;
    const escapedAnchor = anchorName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const escapedName = obj.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const constructorPattern = new RegExp(`^\\s*${escapedAnchor}\\s*=\\s*new\\s+(\\w+)`);
    const assignment = `${groupName ? `${groupName}.` : ""}${obj.name}.${codeAttr}`;
    const escapedAssignment = assignment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const existingPattern = new RegExp(`^\\s*${escapedAssignment}\\s*=`);
    let value = Number(displayValue);
    if (!Number.isFinite(value)) value = displayValue;
    if (codeAttr === "x" && groupName && ["Rechteck", "Ellipse", "Dreieck"].includes(obj.type)) value += (obj.breite || 0) / 2;
    if (codeAttr === "y" && groupName && ["Rechteck", "Ellipse", "Dreieck"].includes(obj.type)) value += (obj.hoehe || obj.breite || 0) / 2;

    if (attrLabel === "farbe") {
        const names = {
            rot: "rot", "grün": "gruen", gruen: "gruen", blau: "blau", gelb: "gelb",
            schwarz: "schwarz", "weiß": "weiss", weiss: "weiss", grau: "grau", braun: "braun",
            orange: "orange", lila: "lila", violett: "violett", tuerkis: "tuerkis", "türkis": "tuerkis",
            hellblau: "hellblau", hellrot: "hellrot", hellgruen: "hellgruen", hellbraun: "hellbraun"
        };
        value = `"${names[String(value).toLowerCase()] || String(value).replace(/\\/g, "\\\\").replace(/\"/g, "\\\"")}"`;
    } else if (typeof value === "string") {
        value = `"${value.replace(/\\/g, "\\\\").replace(/\"/g, "\\\"")}"`;
    }
    const attrLine = `${assignment} = ${value};`;
    const constructorIndex = lines.findIndex(line => constructorPattern.test(line));
    const targetIndex = lines.findIndex(line => existingPattern.test(line));
    if (targetIndex >= 0) {
        lines[targetIndex] = attrLine;
    } else if (constructorIndex < 0) {
        lines.push(attrLine);
    } else {
        const nextConstructor = lines.findIndex((line, index) => index > constructorIndex && /^\s*\w+\s*=\s*new\s+\w+/.test(line));
        const blockEnd = nextConstructor < 0 ? lines.length : nextConstructor;
        const order = OBJECT_CARD_ATTRIBUTE_ORDER[obj.type] || [];
        const keyForOrder = key => obj.type === "Kreis" && key === "x" ? "xM" : obj.type === "Kreis" && key === "y" ? "yM" : key;
        const rank = order.indexOf(attrLabel === "ebene" ? "z" : attrLabel);
        let insertAt = constructorIndex + 1;
        let lastMatching = -1;
        for (let index = constructorIndex + 1; index < blockEnd; index++) {
            const propertyPattern = new RegExp(`^\\s*(?:[A-Za-z_]\\w*\\.)?${escapedName}\\.(\\w+)\\s*=`);
            const propertyMatch = lines[index].match(propertyPattern);
            if (!propertyMatch) continue;
            lastMatching = index;
            const property = propertyMatch[1] === "ebene" ? "z" : propertyMatch[1];
            const existingRank = order.indexOf(keyForOrder(property));
            if (rank >= 0 && existingRank >= 0 && existingRank > rank) {
                insertAt = index;
                lastMatching = -1;
                break;
            }
        }
        if (lastMatching >= 0) insertAt = lastMatching + 1;
        lines.splice(insertAt, 0, attrLine);
    }

    editor.value = lines.join("\n");
    const position = editor.value.indexOf(attrLine) + attrLine.length;
    editor.focus();
    editor.setSelectionRange(position, position);
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    selectedObject = obj;
    updateObjectCard(obj);
}

function updateObjectCard(obj) {
    const card = document.getElementById("object-card");
    if (!card || !obj) return;
    objectCardObjectName = obj.name;
    const hoveredChangedAttribute = card.querySelector(".object-card-changed:hover")?.dataset.attr || null;
    const header = `<div class="class-name">${escapeObjectCardHtml(obj.name)}: ${escapeObjectCardHtml(obj.type)}</div>`;
    let attrs = `<div class="class-attributes">`;
    const editorState = getEditorObjectCardState(obj);
    const visibleProps = OBJECT_CARD_ATTRIBUTE_ORDER[obj.type] || ["x", "y", "farbe", "winkel", "z"];
    const changedAttributes = new Set();
    for (const key of visibleProps) {
        const rawValue = getObjectAttrValue(obj, key);
        if (rawValue === undefined) continue;
        const editorValue = getObjectAttrValue(editorState, key);
        const changed = editorValue === undefined ||
            normalizeObjectCardValue(key, rawValue) !== normalizeObjectCardValue(key, editorValue);
        if (changed) changedAttributes.add(key === "z" ? "ebene" : key);
        const value = formatObjectCardValue(key, rawValue);
        const label = key === "z" ? "ebene" : key;
        const css = changed ? " object-card-changed" : "";
        const hoverHandlers = changed
            ? `onmouseenter="showChangeTooltip(event, 'Veränderte Attributwerte müssen noch in den Editor übernommen werden.'); highlightObjectCardLine(this)" onmouseleave="hideChangeTooltip(); unhighlightObjectCardLine(this)"`
            : `onmouseenter="highlightObjectCardLine(this)" onmouseleave="unhighlightObjectCardLine(this)"`;
        attrs += `<div class="uml-line object-card-attribute${css}" data-attr="${escapeObjectCardHtml(label)}" data-value="${escapeObjectCardHtml(value)}" title="Attribut in den Editor übernehmen" ${hoverHandlers}>${escapeObjectCardHtml(label)}: ${escapeObjectCardHtml(value)}${changed ? '<span class="changeArrow" aria-hidden="true">◀</span>' : ""}</div>`;
    }
    attrs += `</div>`;
    card.innerHTML = header + attrs;
    card.style.display = "block";
    card.style.position = "relative";
    card.style.zIndex = "99999";
    if (!changedAttributes.size || (hoveredChangedAttribute && !changedAttributes.has(hoveredChangedAttribute))) {
        hideChangeTooltip();
    }
    card.onpointerdown = event => {
        const row = event.target.closest(".object-card-attribute");
        if (!row || !card.contains(row)) return;
        event.preventDefault();
        insertObjectCardLine(obj, row.dataset.attr, row.dataset.value);
    };
    card.onpointerout = event => {
        if (!event.relatedTarget || !card.contains(event.relatedTarget)) hideChangeTooltip();
    };
}
//Hilfsfunktion für Rotation
function isInGroup(obj){
    for(let g in groups){
        if(groups[g].members.includes(obj.name)){
            return true;
        }
    }
    return false;
}
// welche Objekte gehören zu welcher Gruppe?
function getGroupOfObject(objName){
    for(let g in groups){
        if(groups[g].members.includes(objName)){
            return g;
        }
    }
    return null;
}


function getRotationCenter(o){
    return { x: o.x, y: o.y };
}

// =========================
// Interpreter
// =========================

function runCode(code, dt){

    for (let k in objects){
        objects[k]._inGroupRotation = false;
    }
    if(currentLine === 0){
        errors = [];
        //Gruppenrotation zurücksetzen
        for(let g in groups){
            delete groups[g]._rotSpeed;
        }
    }

    if(waitTimer > 0){
        waitTimer -= dt;

        if(waitTimer <= 0){
            codeAlreadyRun = false;   // ✅ erlaubt späteres Weiterlaufen
        }
    }

    if(!ctx) return;

    if(!codeAlreadyRun && waitTimer <= 0){
        errors = [];

        const lines = code.split("\n");

        while(currentLine < lines.length) {

            let line = lines[currentLine].trim();

            if (!line || line.startsWith("//")) {
                currentLine++;
                continue;
            }


            // ✅ 1.: Gruppe.Objekt.Methode
            let groupMethodMatch = line.match(/^(\w+)\.(\w+)\.(\w+)\(([^)]*)\);$/);

            if (groupMethodMatch) {

                const groupName = groupMethodMatch[1];
                const objName = groupMethodMatch[2];
                const method = groupMethodMatch[3];

                if (!groups[groupName]) {
                    addError(currentLine, `Gruppe '${groupName}' existiert nicht`);
                    currentLine++;
                    continue;
                }

                if (!groups[groupName].members.includes(objName)) {
                    addError(currentLine, `Objekt '${objName}' nicht in Gruppe '${groupName}'`);
                    currentLine++;
                    continue;
                }

                const obj = objects[objName];

                // Parameter
                const params = groupMethodMatch[4]
                    ? groupMethodMatch[4].split(",").map(p => {
                        p = p.trim();
                        if (!isNaN(parseFloat(p))) return parseFloat(p);
                        return p;
                    })
                    : [];

                if (methods[method]) {
                    methods[method](obj, params);
                }

                currentLine++;
                continue;
            }

            // ✅ 2. Objekt.Methode
            let methodMatch = line.match(/^(\w+)\.(\w+)\(([^)]*)\);$/);

            let objName = null;
            let method = null;

            if (methodMatch) {

                objName = methodMatch[1];
                method = methodMatch[2];
            //Gruppenprüfung

                if (getGroupOfObject(objName)) {
                    addError(
                        currentLine,
                        `Objekt '${objName}' gehört zu einer Gruppe`
                    );

                    currentLine++;
                    continue;
                }
                //Existenz prüfen
                if (!objects[objName] && !groups[objName]) {
                    addError(
                        currentLine,
                        `Objekt '${objName}' existiert nicht`
                    );

                    currentLine++;
                    continue;
                }
            //Methode prüfen
                if (!methods[method]) {
                    addError(
                        currentLine,
                        `Methode '${method}' existiert nicht`
                    );

                    currentLine++;
                    continue;
                }

                // ✅ DIREKT AUSFÜHREN
                const params = methodMatch[3]
                    ? methodMatch[3].split(",").map(p => {
                        p = p.trim();

                        if(p.startsWith('"') || p.startsWith("'")){
                            return p.substring(1, p.length - 1);
                        }

                        if(!isNaN(parseFloat(p))){
                            return parseFloat(p);
                        }

                        return p;
                    })
                    : [];

                if(objects[objName]){
                    applyMethod(objects[objName], method, params);
                }
                else if(groups[objName]){
                    applyMethod(groups[objName], method, params);
                }

                currentLine++;
                continue;
            }



            // ❌ Leerzeichen nach Punkt
            const wrongDot = line.match(/(\w+)\.\s+(\w+)/);

            if(wrongDot){
                addError(
                    currentLine,
                    "Fehler: Leerzeichen nach '.' entfernen"
                );
                currentLine++;
                continue;
            }

            // =========================
            // ✅ Objekterstellung
            // =========================
            let groupMatch = line.match(/^(\w+)\s*=\s*new\s+Gruppe\s*\(([^)]*)\);$/);

            let createMatch = line.match(/^(\w+)\s*=\s*new\s+(\w+)/);

            if(groupMatch){
                const groupName = groupMatch[1];

                const members = groupMatch[2]
                    .split(",")
                    .map(x => x.trim())
                    .filter(x => x.length > 0);

                // ✅ Gruppe als Objekt anlegen
                groups[groupName] = {
                    name: groupName,
                    members: members,
                    vx: 0,
                    vy_move: 0,
                    gravity: 0
                };
                updateGruppeCardVisibility(); // ✅ NEU: Gruppe erstellt → Karte aktualisieren
                console.log("Gruppe erstellt:", groupName, "→", members);

                currentLine++;
                continue;
            }


            if(createMatch){

                const name = createMatch[1];
                const type = createMatch[2];

                if(!objects[name]){

                    const base = {
                        vx:0, vy:0, vy_move:0, gravity:0,
                        jump:false, jumpDone:false, moving:false,
                        winkel:0, rotSpeed:0
                    };

                    if(type === "Rechteck"){
                        objects[name] = {
                            name, type,
                            x:80, y:80, breite:100, hoehe:60,
                            farbe:"blue", visible:true,
                            _topLeftX: null,
                            _topLeftY: null,
                            pivotX:null, pivotY:null,
                            initialized:false, z:0,
                            ...base
                        };
                    }

                    else if(type === "Dreieck"){
                        objects[name] = {
                            name, type,
                            x:250, y:80, breite:80, hoehe:60,
                            farbe:"red", visible:true,
                            _topLeftX: null,
                            _topLeftY: null,
                            pivotX:null, pivotY:null,
                            initialized:false, z:0,
                            ...base
                        };
                    }

                    else if(type === "Kreis"){
                        objects[name] = {
                            name, type,
                            x:450, y:110, radius:40,
                            farbe:"green", visible:true,
                            pivotX:null, pivotY:null,
                            initialized:false, z:0,
                            ...base
                        };
                    }

                    else if(type === "Ellipse"){
                        objects[name] = {
                            name, type,
                            x:600, y:80,
                            breite:120, hoehe:60,
                            farbe:"orange", visible:true,
                            _topLeftX: null,
                            _topLeftY: null,
                            pivotX:null, pivotY:null,
                            initialized:false, z:0,
                            ...base
                        };
                    }

                    else if(type === "Linie"){
                        objects[name] = {
                            name, type,
                            x:160, y:285,
                            laenge: Math.hypot(220-100, 320-250),
                            winkel: Math.atan2(320-250, 220-100) * 180/Math.PI,
                            farbe:"#800080", dicke:3,
                            visible:true,
                            pivotX:null, pivotY:null,
                            initialized:false, z:0,
                            ...base
                        };
                    }

                    if (objects[name]) {
                        window.editorObjectDefaults = window.editorObjectDefaults || {};
                        if (!window.editorObjectDefaults[name]) {
                            window.editorObjectDefaults[name] = { ...objects[name] };
                        }
                    }
                }
            }


            // =========================
            // ✅ globale Befehle
            // =========================

            let globalCanvasMatch = line.match(/^setzeZeichenflaeche\(([^)]*)\);$/);

            if(globalCanvasMatch){
                const params = globalCanvasMatch[1]
                    .split(",")
                    .map(x => parseFloat(x.trim()));

                methods.setzeZeichenflaeche(null, params);

                currentLine++;
                continue;
            }


            let globalWaitMatch = line.match(/^warte\(([^)]*)\);$/);

            if(globalWaitMatch){
                const param = parseFloat(globalWaitMatch[1]);
                waitTimer = (param || 1000) / 1000;

                currentLine++;
                codeAlreadyRun = true;
                return;
            }


            // =========================
            // ✅ Methoden ausführen
            // =========================




            // =========================
            // ✅ Eigenschaften setzen
            // =========================
            const groupPropertyMatch = line.match(/^(\w+)\.(\w+)\.(\w+)\s*=\s*(.+);$/);
            if (groupPropertyMatch) {

                const groupName = groupPropertyMatch[1];
                const innerObjName = groupPropertyMatch[2];
                const prop = groupPropertyMatch[3];
                let value = groupPropertyMatch[4].trim();

                if (!groups[groupName]) {
                    addError(currentLine, `Gruppe '${groupName}' existiert nicht`);
                    currentLine++;
                    continue;
                }

                if (!groups[groupName].members.includes(innerObjName)) {
                    addError(currentLine, `Objekt '${innerObjName}' liegt nicht in Gruppe '${groupName}'`);
                    currentLine++;
                    continue;
                }

                const obj = objects[innerObjName];

                if (!obj) {
                    console.log("DEBUG members:", groups[groupName].members);
                    console.log("DEBUG gesucht:", innerObjName);

                    addError(
                        currentLine,
                        `Objekt '${innerObjName}' existiert nicht (nicht in objects)`
                    );
                    currentLine++;
                    continue;
                }

                // Wert umwandeln
                if (/^".*"$/.test(value) || /^'.*'$/.test(value)) {
                    value = value.slice(1, -1);
                } else if (!isNaN(value)) {
                    value = parseFloat(value);
                }

                obj[prop] = value;

                currentLine++;
                continue;
            }



            let propertyMatch = line.match(/^(\w+)\.(\w+)\s*=\s*(.+);$/);

            if(propertyMatch){

                const propObjName = propertyMatch[1];
                const groupNameCheck = getGroupOfObject(propObjName);

                if(groupNameCheck){
                    addError(
                        currentLine,
                        "Objekt '" + propObjName + "' gehört zu Gruppe '" +
                        groupNameCheck + "'. Verwende " +
                        groupNameCheck + "." + propObjName
                    );
                    currentLine++;
                    continue;
                }

                const prop = propertyMatch[2];
                let value = propertyMatch[3].trim();

                if(objects[propObjName]){

                    const obj = objects[propObjName];


                    if(value.startsWith('"') || value.startsWith("'")){
                        value = value.substring(1, value.length - 1).trim();
                    } else if (prop === "farbe") {
                        value = value.trim();
                    } else {
                        value = parseFloat(value);
                    }

                    if(prop === "farbe"){
                        obj.farbe = (value || "").toString().trim();
                    }
                    else if(prop === "ebene"){
                        obj.z = value;
                    }
                    else {

                        // ✅ Rechteck / Ellipse / Dreieck → von oben links auf Mittelpunkt
                        if ((obj.type === "Rechteck" || obj.type === "Ellipse" || obj.type === "Dreieck")) {

                            if (prop === "x") {
                                obj._topLeftX = value;
                                // sofort Mittelpunkt X berechnen, falls Breite bekannt
                                if (obj.breite !== undefined) {
                                    obj.x = obj._topLeftX + obj.breite / 2;
                                }
                            }
                            else if (prop === "y") {
                                obj._topLeftY = value;
                                // sofort Mittelpunkt Y berechnen, falls Hoehe oder Breite bekannt
                                if (obj.hoehe !== undefined || obj.breite !== undefined) {
                                    const h = obj.hoehe !== undefined ? obj.hoehe : obj.breite;
                                    obj.y = obj._topLeftY + h / 2;
                                }
                            }
                            else {
                                obj[prop] = value;
                            }

                            // ✅ IMMER NACH ALLEM berechnen (falls beide TopLeft gesetzt wurden)
                            if (
                                obj._topLeftX !== null &&
                                obj._topLeftY !== null &&
                                obj.breite !== undefined &&
                                (obj.hoehe !== undefined || obj.type === "Dreieck")
                            ) {
                                const h = obj.hoehe !== undefined ? obj.hoehe : obj.breite;

                                obj.x = obj._topLeftX + obj.breite / 2;
                                obj.y = obj._topLeftY + h / 2;
                            }
                        }

                        // ✅ Linie → aus Start & Endpunkt berechnen
                        else if (obj.type === "Linie") {

                            obj[prop] = value;

                            const ep = getLineEndpoints(obj);

                            // Wenn ein Endpunkt-Attribut gesetzt wurde, überschreiben wir die berechneten Werte
                            if (prop === "xA") ep.xA = value;
                            if (prop === "yA") ep.yA = value;
                            if (prop === "xE") ep.xE = value;
                            if (prop === "yE") ep.yE = value;

                            const dx = ep.xE - ep.xA;
                            const dy = ep.yE - ep.yA;

                            obj.laenge = Math.hypot(dx, dy);
                            obj.winkel = Math.atan2(dy, dx) * 180 / Math.PI;

                            obj.x = (ep.xA + ep.xE) / 2;
                            obj.y = (ep.yA + ep.yE) / 2;
                        }


                        // ✅ alles andere normal
                        // ✅ Kreis: xM / yM unterstützen
                        else if (obj.type === "Kreis") {

                            if (prop === "xM") {
                                obj.x = value;
                            }
                            else if (prop === "yM") {
                                obj.y = value;
                            }
                            else {
                                obj[prop] = value;
                            }
                        }
                        // ✅ alles andere normal
                        else {
                            obj[prop] = value;
                        }

                        // ✅ Mittelpunkt berechnen (wenn alles vorhanden)
                        if (
                            obj._topLeftX !== null &&
                            obj._topLeftY !== null &&
                            obj.breite !== undefined &&
                            (obj.hoehe !== undefined || obj.type === "Dreieck")
                        ) {
                            const h = obj.hoehe !== undefined ? obj.hoehe : obj.breite;

                            obj.x = obj._topLeftX + obj.breite / 2;
                            obj.y = obj._topLeftY + h / 2;
                        }

                    }
                }
            }

            currentLine++;
        }

        window.editorObjectReferences = {};
        for (const name in objects) {
            window.editorObjectReferences[name] = { ...objects[name] };
        }
        if (rememberedSelectedObjectName) {
            const restoredObject = objects[rememberedSelectedObjectName];
            if (restoredObject) {
                selectedObject = restoredObject;
                selectedGroup = null;
                const groupName = getGroupOfObject(restoredObject.name);
                if (groupName) selectedGroup = groups[groupName];
                saveOriginalObjectAttrs(restoredObject);
                updateObjectCard(restoredObject);
                drawObjects();
            } else {
                selectedObject = null;
                selectedGroup = null;
                objectCardObjectName = null;
                const card = document.getElementById("object-card");
                if (card) card.style.display = "none";
            }
            rememberedSelectedObjectName = null;
        }
        codeAlreadyRun = true;
    }

    // =========================
    // Bewegung (wandern)
    // =========================

    for (let key in objects){

        const obj = objects[key];

        if(obj === dragObject) continue;

        // ✅ NEU: Gruppenzugehörigkeit prüfen
        if (getGroupOfObject(obj.name)) continue;
        if (obj.vx !== 0 || obj.vy_move !== 0) {
            console.log("MOVE:", obj.name, obj.vx);
        }


        // ✅ Einzelobjekt bewegen
        if (obj.x !== undefined) {
            obj.x += (obj.vx || 0) * dt;
        }

        if (obj.y !== undefined) {
            obj.y += (obj.vy_move || 0) * dt;
        }
    }

// =========================
// ✅ PRO-LEVEL: Gruppen-Physik
// =========================

    for (let gName in groups){

        const g = groups[gName];
        if(!g.gravity) continue;

        g.vy += g.gravity * dt;

// ✅ Bewegung SOFORT anwenden (wichtig!)
        for (let name of g.members){
            const o = objects[name];
            if(!o) continue;

            o.y += g.vy * dt;
        }

        // Boden
        if(g.ground !== undefined){

            let hit = false;

            for (let name of g.members){
                const o = objects[name];
                if(!o) continue;

                let bottom = o.y;

                if (o.type === "Rechteck" || o.type === "Ellipse" || o.type === "Dreieck") {
                    bottom = o.y + o.hoehe / 2;
                }
                else if (o.type === "Kreis") {
                    bottom = o.y + o.radius;
                }

                if(bottom >= g.ground){
                    hit = true;
                }
            }

            if(hit){

                // ✅ Gruppe nach oben korrigieren
                let maxOverlap = 0;

                for (let name of g.members){
                    const o = objects[name];
                    if(!o) continue;

                    let bottom = o.y;

                    if (o.type === "Rechteck" || o.type === "Ellipse" || o.type === "Dreieck") {
                        bottom = o.y + o.hoehe / 2;
                    }
                    else if (o.type === "Kreis") {
                        bottom = o.y + o.radius;
                    }

                    const overlap = bottom - g.ground;
                    if(overlap > maxOverlap){
                        maxOverlap = overlap;
                    }
                }

                // ✅ ALLE Objekte gleich verschieben
                for (let name of g.members){
                    const o = objects[name];
                    if(!o) continue;

                    o.y -= maxOverlap;
                }

// ✅  Bounce / Stop
                if(!g.initialJump){

                    // ✅ FALLEN → sofort stoppen
                    g.vy = 0;
                    g.gravity = 0;

                } else {

                    // ✅ HUEPFEN → gedämpfter Bounce
                    g.vy = -g.vy * (g.bounce || 0.7);

                    // ✅ Stop wenn Energie zu klein
                    if(Math.abs(g.vy) < 20){
                        g.vy = 0;
                        g.gravity = 0;
                    }
                }

            }
        }

    }


    // =========================
    // Physik + Rotation
    // =========================

    for (let key in objects){
        const obj = objects[key];

// ❌ Wenn Objekt in Gruppe → KEINE eigene Physik
        // ✅ nur stoppen, wenn Objekt AKTUELL wirklich in Gruppe ist

        if (getGroupOfObject(obj.name)) continue;

        // ✅ WICHTIG: Objekt gerade gezogen? → KEINE Physik!
        if(obj === dragObject) continue;


        if(obj.rotSpeed !== 0){

            obj.pivotX = obj.x;
            obj.pivotY = obj.y;

            const angle = obj.rotSpeed * dt;

            // ✅ NUR WINKEL ÄNDERN
            obj.winkel -= angle;
        }

        if(obj.gravity){

            obj.vy += obj.gravity * dt;

            // ✅ NUR Mittelpunkt bewegen
            obj.y += obj.vy * dt;

            // ✅ TopLeft synchronisieren
            if (obj.type === "Rechteck" || obj.type === "Ellipse" || obj.type === "Dreieck") {


            }

            const currentY = obj.y;

            if(obj.ground !== undefined && currentY >= obj.ground){

                obj.y = obj.ground;

                // ✅ FALLEN → kein Bounce
                if(!obj.initialJump){

                    obj.vy = 0;
                    obj.gravity = 0;

                }
                // ✅ HUEPFEN → Bounce erlauben

                else {

                    // ✅ HUEPFEN → gedämpfter Bounce
                    obj.vy = -obj.vy * (obj.bounce || 0.7);

                    // ✅ STOP wenn Energie weg
                    if(Math.abs(obj.vy) < 20){
                        obj.vy = 0;
                        obj.gravity = 0;
                    }
                }

            }

        }
    }

// =========================
// ✅ Objekte folgen der Gruppe
// =========================
    for (let gName in groups){

        const g = groups[gName];
        const moveX = (g.vx || 0) * dt;
        const moveY = (g.vy_move || 0) * dt;

        for (let name of g.members){

            const o = objects[name];
            if(!o) continue;

            o.x += moveX;
            o.y += moveY;


        }

        if (g.pivotX !== undefined) g.pivotX += moveX;
        if (g.pivotY !== undefined) g.pivotY += moveY;
    }

    // =========================
    //(Gruppenrotation)
    // =========================


    for(let gName in groups){

        const g = groups[gName];

// ✅ NEU: statisches Drehen (einmalig)
        if(g._winkel !== undefined){

            let cx = 0, cy = 0, count = 0;

            for(let name of g.members){
                const o = objects[name];
                if(!o) continue;

                cx += o.x;
                cy += o.y;
                count++;
            }

            cx /= count;
            cy /= count;

            const rad = g._winkel * Math.PI / 180;

            for(let name of g.members){
                const o = objects[name];
                if(!o) continue;

                const dx = o.x - cx;
                const dy = o.y - cy;

                o.x = cx + dx * Math.cos(rad) - dy * Math.sin(rad);
                o.y = cy + dx * Math.sin(rad) + dy * Math.cos(rad);

                o.winkel = g._winkel;
            }

            delete g._winkel; // ✅ nur einmal drehen!
        }

        if(!g || !g._rotSpeed) continue;

        const speed = g._rotSpeed;
        if(speed === 0) continue;

        // ✅ Mittelpunkt JEDE FRAME neu berechnen
        let cx, cy;

// ✅ WENN Pivot gesetzt → verwenden
        if(g.pivotX !== undefined && g.pivotY !== undefined){
            cx = g.pivotX;
            cy = g.pivotY;
        }
        else {
            // ✅ sonst normalen Mittelpunkt
            cx = 0;
            cy = 0;
            let count = 0;

            for(let name of g.members){
                const o = objects[name];
                if(!o) continue;

                cx += o.x;
                cy += o.y;
                count++;
            }

            if(count === 0) continue;

            cx /= count;
            cy /= count;
        }

        const rad = -speed * dt * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        for(let name of g.members){
            const o = objects[name];
            if(!o) continue;

            const c = getRotationCenter(o);

            let dx = c.x - cx;
            let dy = c.y - cy;

            const nx = cx + dx * cos - dy * sin;
            const ny = cy + dx * sin + dy * cos;

            const shiftX = nx - c.x;
            const shiftY = ny - c.y;

            o.x += shiftX;
            o.y += shiftY;

// ✅ Pivot mitverschieben!
            if (o.pivotX !== null) {
                o.pivotX += shiftX;
            }
            if (o.pivotY !== null) {
                o.pivotY += shiftY;
            }

            o.winkel -= speed * dt;
        }
    }




    for(let key in objects){
        objects[key].initialized = true;
    }

    drawRulers();   // ✅ JEDES FRAME neu zeichnen
    alignRulers();
    drawObjects();

    if(selectedObject){
        updateObjectCard(selectedObject);
    }


    function applyMethod(obj, method, params){
        if(methods[method]){
            methods[method](obj, params);
        }
        else{
            addError(currentLine,
                "Methode '" + method + "' existiert nicht");
        }
    }
}

// =========================
// Animation
// =========================

function startAnimation(){
    rememberedSelectedObjectName = objectCardObjectName;
    objectCardObjectName = null;
    hideChangeTooltip();
    for(let key in objects){
        objects[key].rotSpeed = 0;
        objects[key].winkel = 0;
    }

    isPaused = false;
    const btn = document.getElementById("pauseBtn");
    if(btn){
        btn.textContent = "Pause";
        btn.classList.remove("active"); // ✅ wieder normal
    }
    stopAnimation();   // ✅ alles beenden

    // ✅ IMMER komplett neu starten
    objects = {};
    deadObjects = {};
    groups = {};

    codeAlreadyRun = false;
    currentLine = 0;
    waitTimer = 0;
    errors = [];

    selectedObject = null;
    originalObjectAttrs = null;
    dragObject = null;
    isDragging = false;
    selectedGroup = null;
    updateGruppeCardVisibility(); // ✅ NEU: Gruppe zurücksetzen → Karte aktualisieren
    // ✅ currentCode NICHT mehr überschreiben!
// wird bereits von executeCode() oder runSelection() gesetzt
    if(!currentCode){
        console.error("Kein Code vorhanden!");
    }

    let lastTime = null;

    function loop(time){

        if(lastTime === null){
            lastTime = time;
        }

        let dt = (time - lastTime) / 1000;
        lastTime = time;

        if(!isPaused){
            runCode(currentCode, dt);
            if(currentLine === 0 || !codeAlreadyRun){
                renderEditor(currentCode);
            }
        }

        animationId = requestAnimationFrame(loop);
    }

    animationId = requestAnimationFrame(loop);
}

function stopAnimation(){

    if(animationId !== null){
        cancelAnimationFrame(animationId);
        animationId = null;
    }

    // ✅ Interpreter zurücksetzen
    currentLine = 0;
    codeAlreadyRun = false;
    waitTimer = 0;

    // ✅ Auswahl & Drag zurücksetzen
    selectedObject = null;
    originalObjectAttrs = null;
    dragObject = null;
    isDragging = false;

    // ✅ Canvas neu zeichnen (wichtig!)
    drawObjects();

    drawRulers();
    alignRulers();
}

function pauseAnimation(){

    isPaused = !isPaused;

    const btn = document.getElementById("pauseBtn");

    if(!btn) return;

    if(isPaused){
        btn.textContent = "Weiter";
        btn.classList.add("active");   // ✅ blau
    } else {
        btn.textContent = "Pause";
        btn.classList.remove("active"); // ✅ normal
    }
}

// =========================
// Lineale Zeichnen
// =========================

function drawRulers() {

    const top = document.getElementById("rulerTop");
    const left = document.getElementById("rulerLeft");

    const dpr = window.devicePixelRatio || 1;

    const ctxTop = top.getContext("2d");
    const ctxLeft = left.getContext("2d");

    const w = logicalWidth;
    const h = logicalHeight;

    // =========================
    // Reset & Clear
    // =========================
    ctxTop.setTransform(1, 0, 0, 1, 0, 0);
    ctxTop.clearRect(0, 0, top.width, top.height);

    ctxLeft.setTransform(1, 0, 0, 1, 0, 0);
    ctxLeft.clearRect(0, 0, left.width, left.height);

    // =========================
    // Skalierung setzen
    // =========================
    ctxTop.save();
    ctxTop.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctxLeft.save();
    ctxLeft.setTransform(dpr, 0, 0, dpr, 0, 0);

    // =========================
    // Hintergrund
    // =========================
    ctxTop.fillStyle = "#f4f4f4";   // hellgrau wie früher
    ctxTop.fillRect(0, 0, w, 20);

    ctxLeft.fillStyle = "#f4f4f4";
    ctxLeft.fillRect(0, 0, 30, h);

    // =========================
    // Stil
    // =========================
    ctxTop.strokeStyle = "#000";
    ctxLeft.strokeStyle = "#000";

    ctxTop.lineWidth = 1;
    ctxLeft.lineWidth = 1;

    ctxTop.fillStyle = "#000";
    ctxLeft.fillStyle = "#000";

    ctxTop.font = "10px Arial";
    ctxLeft.font = "10px Arial";

    // =========================
    // X-Lineal (oben)
    // =========================
    for (let x = 0; x <= w; x += 10) {

        let length;

        if (x % 100 === 0) {
            length = 15;     // große Striche
        }
        else if (x % 50 === 0) {
            length = 11;     // mittlere Striche ✅
        }
        else {
            length = 6;      // kleine Striche
        }

        ctxTop.beginPath();
        ctxTop.moveTo(x + 0.5, 20);
        ctxTop.lineTo(x + 0.5, 20 - length);
        ctxTop.stroke();

        // ✅ Zahlen alle 100px
        if (x % 100 === 0) {

            const text = x.toString();
            const textWidth = ctxTop.measureText(text).width;

            // ✅ wenn zu nah am Rand → nach links schieben
            let tx = x + 2;

            if (tx + textWidth > w) {
                tx = w - textWidth - 2;
            }

            ctxTop.fillText(text, tx, 10);

        }
    }

    // =========================
    // Y-Lineal (links)
    // =========================
    for (let y = 0; y <= h; y += 10) {

        let length;

        if (y % 100 === 0) {
            length = 15;
        }
        else if (y % 50 === 0) {
            length = 11;
        }
        else {
            length = 6;
        }

        ctxLeft.beginPath();
        ctxLeft.moveTo(30, y + 0.5);
        ctxLeft.lineTo(30 - length, y + 0.5);
        ctxLeft.stroke();

        // ✅ Zahlen alle 100px
        if (y % 100 === 0) {

            const text = y.toString();

            // ✅ Standard-Position
            let ty = y + 10;

            // ✅ wenn unten → nach oben schieben
            if (ty > h - 2) {
                ty = h - 2;
            }

            ctxLeft.fillText(text, 2, ty);
        }
    }

    ctxTop.restore();
    ctxLeft.restore();
}


function alignRulers(){
    const left = document.getElementById("rulerLeft");
    const top = document.getElementById("rulerTop");

    const offset = left.offsetWidth;

    top.style.marginLeft = offset + "px";
}

// =========================
// Positionierungslinien vom Objekt zum Lineal
// =========================

function drawGuides(obj){

    if(!obj) return;

    ctx.save();

    ctx.strokeStyle = "#999";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);

    let x, y;

    // ✅ Rechteck / Ellipse / Dreieck → oben links


    if (
        obj.type === "Rechteck" ||
        obj.type === "Ellipse" ||
        obj.type === "Dreieck"
    ){
        x = obj.x - obj.breite / 2;
        y = obj.y - obj.hoehe / 2;
    }
    else if (obj.type === "Kreis"){
        x = obj.x;
        y = obj.y;
    }
    else if (obj.type === "Linie") {
        const ep = getLineEndpoints(obj);
        x = ep.xA;
        y = ep.yA;
    }
    else {
        x = obj.x;
        y = obj.y;
    }

    if (x === undefined) return;

    // vertikal
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, 0);
    ctx.stroke();

    // horizontal
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(0, y);
    ctx.stroke();

    ctx.restore();
}




// =========================
// Zeichnen
// =========================

function drawObjects() {

    if (!ctx || !canvas) return;

    // ✅ Canvas sauber löschen (ohne Transform!)
    const dpr = window.devicePixelRatio || 1;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

// ✅ ganz wichtig: wieder skalieren
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const list = Object.values(objects);

// hinten → vorne sortieren
    list.sort((a, b) => (a.z || 0) - (b.z || 0));

    for (let obj of list) {
        if (obj.visible === false) continue;

        let color = obj.farbe;

        if (!color || typeof color !== "string") {
            color = "blue";
        }

// ✅ HIER DIE MAGIE
        const renderColor =
            (typeof color === "string"
                ? colorMap[color.toLowerCase()]
                : null) || color;

        ctx.fillStyle = renderColor;
        ctx.strokeStyle = renderColor;


        // =========================
        // RECHTECK
        // =========================
        if (obj.type === "Rechteck") {

            const x = obj.x - obj.breite / 2;
            const y = obj.y - obj.hoehe / 2;
            ctx.save();

// ✅ optional: Rotation um Mittelpunkt


            if (obj.winkel) {
                ctx.translate(obj.x, obj.y);
                ctx.rotate(obj.winkel * Math.PI / 180);
                ctx.fillRect(-obj.breite/2, -obj.hoehe/2, obj.breite, obj.hoehe);
            } else {
                ctx.fillRect(x, y, obj.breite, obj.hoehe);
            }

            ctx.restore();
        }


            // =========================
            // KREIS
        // =========================
        else if (obj.type === "Kreis") {

            ctx.save();
            ctx.translate(obj.x, obj.y);

            ctx.beginPath();
            ctx.arc(0, 0, obj.radius, 0, 2*Math.PI);
            ctx.fill();

            ctx.restore();
        }

            // =========================
            // ELLIPSE
        // =========================
        else if (obj.type === "Ellipse") {

            ctx.save();

            ctx.translate(obj.x, obj.y);
            ctx.rotate((obj.winkel || 0) * Math.PI / 180);

            ctx.beginPath();
            ctx.ellipse(0, 0, obj.breite/2, obj.hoehe/2, 0, 0, 2*Math.PI);
            ctx.fill();

            ctx.restore();
        }

            // =========================
            // DREIECK
        // =========================
        else if (obj.type === "Dreieck") {

            ctx.save();
            ctx.translate(obj.x, obj.y);
            ctx.rotate((obj.winkel || 0) * Math.PI / 180);

            const offset = Number(obj.versatz || 0);

            ctx.beginPath();

            ctx.moveTo(offset, -obj.hoehe / 2);
            ctx.lineTo(-obj.breite / 2, obj.hoehe / 2);
            ctx.lineTo(obj.breite / 2, obj.hoehe / 2);

            ctx.closePath();
            ctx.fill();

            ctx.restore();
        }


// =========================
// LINIE
// =========================
        else if (obj.type === "Linie") {

            ctx.save();
            ctx.translate(obj.x, obj.y);
            ctx.rotate(obj.winkel * Math.PI / 180);

            ctx.beginPath();
            ctx.moveTo(-obj.laenge/2, 0);
            ctx.lineTo(obj.laenge/2, 0);
            ctx.lineWidth = obj.dicke || 2;
            ctx.stroke();

            ctx.restore();

            // ✅ Endpunkte zeichnen (nur wenn selektiert)
            if (obj === selectedObject) {

                const ep = getLineEndpoints(obj);

                ctx.fillStyle = "#fff";
                ctx.strokeStyle = "#333";

                const r = 7; // ✅ Etwas größere Markierungspunkte

                ctx.beginPath();
                ctx.arc(ep.xA, ep.yA, r, 0, 2*Math.PI);
                ctx.fill();
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(ep.xE, ep.yE, r, 0, 2*Math.PI);
                ctx.fill();
                ctx.stroke();
            }
        }



// ✅ ✅ ✅ HIER EINFÜGEN (Markierung)
        if (
            obj === selectedObject ||
            (selectedGroup && selectedGroup.members.includes(obj.name))
        ) {
            ctx.strokeStyle = "#555";
            ctx.lineWidth = 1;


            if (
                obj.type === "Rechteck" ||
                obj.type === "Ellipse" ||
                obj.type === "Dreieck"
            )
            {


                ctx.save();

                ctx.translate(obj.x, obj.y);
                ctx.rotate((obj.winkel || 0) * Math.PI / 180);

                ctx.strokeRect(
                    -obj.breite / 2,
                    -obj.hoehe / 2,
                    obj.breite,
                    obj.hoehe
                );

                ctx.restore();
            }

            else if (obj.type === "Kreis") {
                ctx.beginPath();
                ctx.arc(obj.x, obj.y, obj.radius, 0, 2*Math.PI);
                ctx.stroke();
            }

            else if (obj.type === "Linie") {

                ctx.save();
                ctx.translate(obj.x, obj.y);
                ctx.rotate(obj.winkel * Math.PI/180);

                ctx.strokeStyle = "#555";
                ctx.lineWidth = (obj.dicke || 2) + 1;

                ctx.beginPath();
                ctx.moveTo(-obj.laenge/2, 0);
                ctx.lineTo(obj.laenge/2, 0);
                ctx.stroke();

                ctx.restore();
            }


        }

    }
    // ✅ Guides IMMER ganz oben zeichnen
    if (dragObject || selectedObject) {
        drawGuides(dragObject || selectedObject);
    }

}

// =========================
// ✅ Vollbild-Skalierung
// =========================

function scaleCanvasToScreen(){

    const wrapper = document.getElementById("canvasWrapper");

    const screenW = window.innerWidth;
    const screenH = window.innerHeight;

    const scaleX = screenW / logicalWidth;
    const scaleY = screenH / logicalHeight;

    const scale = Math.min(scaleX, scaleY);

    // ✅ Mittelpunkt verwenden!
    wrapper.style.position = "absolute";
    wrapper.style.left = "50%";
    wrapper.style.top = "50%";

    wrapper.style.transform = `translate(-50%, -50%) scale(${scale})`;
    wrapper.style.transformOrigin = "center center";
}

function resetCanvasScale(){

    const wrapper = document.getElementById("canvasWrapper");

    wrapper.style.transform = "";
    wrapper.style.position = "";
    wrapper.style.left = "";
    wrapper.style.top = "";
}

// =========================
// Reset
// =========================

function resetObjects(){
    objects = {};
    deadObjects = {};
    groups = {};
    selectedGroup = null;

    updateGruppeCardVisibility(); // ✅ NEU
}
// =========================
// ✅ Resize im Vollbild
// =========================

window.addEventListener("resize", () => {
    if (document.fullscreenElement) {
        scaleCanvasToScreen();
    }

    document.addEventListener("fullscreenchange", () => {

        const container = document.getElementById("right");

        if (!document.fullscreenElement) {
            container.classList.remove("fullscreen-mode");
            resetCanvasScale();
        }
    });
});
