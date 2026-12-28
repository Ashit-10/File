// ==========================================
// IMAGE GALLERY - COMPLETE FIXED SCRIPT.JS
// ==========================================

const ZIP_FOLDER = "img/";
const ZIP_LIST_FILE = "zips.json";
const IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|gif|webp|bmp|avif)$/i;

const MIME_TYPES = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    avif: "image/avif"
};

const gallery = document.getElementById("gallery");
const status = document.getElementById("status");

let progressWrap = null;
let progressBar = null;

let totalImages = 0;
let totalArchives = 0;
let loadedArchives = 0;
let objectURLs = [];

function ensureProgressBar() {
    if (!status || progressBar) return;
    progressWrap = document.createElement("div");
    progressWrap.className = "progress-wrap";

    progressBar = document.createElement("div");
    progressBar.className = "progress-bar";

    progressWrap.appendChild(progressBar);
    status.insertAdjacentElement("afterend", progressWrap);
}

function setProgress(percent, done = false) {
    ensureProgressBar();
    if (!progressBar || !progressWrap) return;

    const clamped = Math.max(0, Math.min(100, percent));
    progressBar.style.width = `${clamped}%`;
    progressWrap.classList.toggle("is-done", done);
}

function updateStatus(message) {
    if (status) {
        status.textContent = message;
    }
}

function getMimeType(filename) {
    const ext = (filename.split(".").pop() || "").toLowerCase();
    return MIME_TYPES[ext] || "application/octet-stream";
}

function revokeAllObjectURLs() {
    objectURLs.forEach(url => URL.revokeObjectURL(url));
    objectURLs = [];
}

function isValidImage(filename) {
    if (typeof filename !== "string") return false;
    const normalized = filename.replace(/\\/g, "/").trim().normalize("NFC");
    const parts = normalized.split("/").filter(Boolean);
    const name = parts[parts.length - 1] || "";
    if (!name) return false;
    if (parts.some(part => part === "__MACOSX" || part.startsWith(".") || part.startsWith("._"))) {
        return false;
    }
    return IMAGE_EXTENSIONS.test(name);
}

function triggerOriginalDownload(filename, originalBlob) {
    const url = URL.createObjectURL(originalBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function createImageCard(filename, originalBlob) {
    const previewURL = URL.createObjectURL(originalBlob);
    objectURLs.push(previewURL);

    const card = document.createElement("div");
    card.className = "card";

    const image = document.createElement("img");
    image.className = "preview";
    image.src = previewURL;
    image.alt = filename;
    image.loading = "lazy";

    image.onerror = () => {
        URL.revokeObjectURL(previewURL);
        objectURLs = objectURLs.filter(u => u !== previewURL);
        if (card.isConnected) {
            card.remove();
            totalImages = Math.max(0, totalImages - 1);
            updateStatus(`Loaded ${loadedArchives} of ${totalArchives} ZIP files | ${totalImages} images`);
        }
    };

    const details = document.createElement("div");
    details.className = "details";

    const name = document.createElement("span");
    name.className = "filename";
    name.textContent = filename;
    name.title = filename;

    const downloadButton = document.createElement("button");
    downloadButton.type = "button";
    downloadButton.className = "download";
    downloadButton.textContent = "Download";
    downloadButton.addEventListener("click", () => {
        triggerOriginalDownload(filename, originalBlob);
    });

    details.appendChild(name);
    details.appendChild(downloadButton);

    card.appendChild(image);
    card.appendChild(details);
    gallery.appendChild(card);

    totalImages++;
}

function sortEntriesNaturally(entries) {
    return entries.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
    );
}

async function loadZip(zipFilename, archiveIndex) {
    try {
        const zipURL = ZIP_FOLDER + encodeURIComponent(zipFilename);
        updateStatus(`Loading ${zipFilename} (${archiveIndex + 1}/${totalArchives})...`);
        setProgress(((archiveIndex + 0.15) / Math.max(1, totalArchives)) * 95);

        const response = await fetch(zipURL);
        if (!response.ok) {
            throw new Error(`Failed to load ${zipFilename}: ${response.status}`);
        }

        const zipBlob = await response.blob();
        const zip = await JSZip.loadAsync(zipBlob);

        let imageEntries = Object.values(zip.files).filter(
            entry => !entry.dir && isValidImage(entry.name)
        );
        imageEntries = sortEntriesNaturally(imageEntries);

        const entryCount = Math.max(1, imageEntries.length);

        for (let i = 0; i < imageEntries.length; i++) {
            const entry = imageEntries[i];
            try {
                const rawBlob = await entry.async("blob");
                const filename = entry.name.replace(/\\/g, "/").split("/").pop().trim();
                if (!filename || filename.startsWith("._") || rawBlob.size < 64) {
                    continue;
                }

                const originalBlob = rawBlob.type
                    ? rawBlob
                    : new Blob([rawBlob], { type: getMimeType(filename) });

                createImageCard(filename, originalBlob);

                const archiveFraction = (archiveIndex + (i + 1) / entryCount) / Math.max(1, totalArchives);
                setProgress(archiveFraction * 98);
            } catch (error) {
                console.error("Image extraction failed:", entry.name, error);
            }
        }

        loadedArchives++;
        updateStatus(`Loaded ${loadedArchives} of ${totalArchives} ZIP files | ${totalImages} images`);
        setProgress((loadedArchives / Math.max(1, totalArchives)) * 98);
    } catch (error) {
        console.error("ZIP loading error:", zipFilename, error);
        updateStatus(`Error loading ${zipFilename}. Continuing...`);
    }
}

async function loadAllZips() {
    try {
        if (!gallery) {
            throw new Error("Gallery element #gallery not found.");
        }

        revokeAllObjectURLs();
        gallery.innerHTML = "";
        totalImages = 0;
        loadedArchives = 0;

        setProgress(5);
        updateStatus("Loading ZIP list...");

        const response = await fetch(`${ZIP_LIST_FILE}?t=${Date.now()}`);
        if (!response.ok) {
            throw new Error("Could not load zips.json");
        }

        const data = await response.json();
        const archives = Array.isArray(data)
            ? data
            : (data.archives || data.zips || []);

        if (!Array.isArray(archives) || archives.length === 0) {
            updateStatus("No ZIP files found.");
            setProgress(100, true);
            return;
        }

        totalArchives = archives.length;

        for (let i = 0; i < archives.length; i++) {
            const archive = archives[i];
            const zipFilename = typeof archive === "string" ? archive : archive?.name;
            if (!zipFilename) continue;
            await loadZip(zipFilename, i);
        }

        updateStatus(`Gallery loaded successfully! ${totalImages} images from ${loadedArchives} ZIP files.`);
        setProgress(100, true);
    } catch (error) {
        console.error("Gallery error:", error);
        updateStatus("Unable to load gallery. Please check zips.json and ZIP files.");
        setProgress(100, true);
    }
}

window.addEventListener("beforeunload", revokeAllObjectURLs);
document.addEventListener("DOMContentLoaded", loadAllZips);
