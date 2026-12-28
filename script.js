// ==========================================
// IMAGE GALLERY - COMPLETE FIXED SCRIPT.JS
// ==========================================

// Configuration
const ZIP_FOLDER = "img/";
const ZIP_LIST_FILE = "zips.json";

// Supported image formats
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

// DOM elements
const gallery = document.getElementById("gallery");
const status = document.getElementById("status");

// Global variables
let totalImages = 0;
let totalArchives = 0;
let loadedArchives = 0;
let objectURLs = [];


// ==========================================
// 1. UPDATE STATUS
// ==========================================

function updateStatus(message) {
    if (status) {
        status.textContent = message;
    }
}


// ==========================================
// 2. HELPERS: MIME & OBJECT URL CLEANUP
// ==========================================

function getMimeType(filename) {
    const ext = (filename.split(".").pop() || "").toLowerCase();
    return MIME_TYPES[ext] || "application/octet-stream";
}

function revokeAllObjectURLs() {
    objectURLs.forEach(url => {
        URL.revokeObjectURL(url);
    });
    objectURLs = [];
}


// ==========================================
// 3. CHECK VALID IMAGE FILES
// ==========================================

function isValidImage(filename) {
    if (typeof filename !== "string") return false;

    const normalized = filename.replace(/\\/g, "/").trim().normalize("NFC");
    const parts = normalized.split("/").filter(Boolean);
    const name = parts[parts.length - 1] || "";

    if (!name) return false;

    // Reject macOS AppleDouble (._*), hidden files/folders, and __MACOSX anywhere in path
    if (parts.some(part =>
        part === "__MACOSX" ||
        part.startsWith(".") ||
        part.startsWith("._")
    )) {
        return false;
    }

    return IMAGE_EXTENSIONS.test(name);
}


// ==========================================
// 4. CREATE IMAGE CARD
// ==========================================

function createImageCard(filename, blob) {
    const imageURL = URL.createObjectURL(blob);
    objectURLs.push(imageURL);

    // Main card
    const card = document.createElement("div");
    card.className = "image-card";

    // Image preview
    const image = document.createElement("img");
    image.src = imageURL;
    image.alt = filename;
    image.loading = "lazy";

    // Remove broken/corrupt cards (e.g., stray AppleDouble files)
    image.onerror = () => {
        URL.revokeObjectURL(imageURL);
        objectURLs = objectURLs.filter(url => url !== imageURL);
        if (card.isConnected) {
            card.remove();
            totalImages = Math.max(0, totalImages - 1);
            updateStatus(
                `Loaded ${loadedArchives} of ${totalArchives} ZIP files | ${totalImages} images`
            );
        }
    };

    // Image footer
    const footer = document.createElement("div");
    footer.className = "image-footer";

    // Filename
    const name = document.createElement("span");
    name.className = "image-name";
    name.textContent = filename;
    name.title = filename;

    // Download button
    const downloadButton = document.createElement("a");
    downloadButton.href = imageURL;
    downloadButton.download = filename;
    downloadButton.textContent = "Download";
    downloadButton.className = "download-btn";

    // Assemble card
    footer.appendChild(name);
    footer.appendChild(downloadButton);

    card.appendChild(image);
    card.appendChild(footer);

    gallery.appendChild(card);

    totalImages++;
}


// ==========================================
// 5. SORT IMAGES NATURALLY
// ==========================================

function sortEntriesNaturally(entries) {
    return entries.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, {
            numeric: true,
            sensitivity: "base"
        })
    );
}


// ==========================================
// 6. LOAD IMAGES FROM ZIP
// ==========================================

async function loadZip(zipFilename) {
    try {
        const zipURL = ZIP_FOLDER + encodeURIComponent(zipFilename);
        updateStatus(`Loading ${zipFilename}...`);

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

        for (const entry of imageEntries) {
            try {
                const rawBlob = await entry.async("blob");
                const filename = entry.name
                    .replace(/\\/g, "/")
                    .split("/")
                    .pop()
                    .trim();

                // Skip empty/tiny AppleDouble or junk payloads
                if (!filename || filename.startsWith("._") || rawBlob.size < 64) {
                    continue;
                }

                const blob = rawBlob.type
                    ? rawBlob
                    : new Blob([rawBlob], { type: getMimeType(filename) });

                createImageCard(filename, blob);
            } catch (error) {
                console.error("Image extraction failed:", entry.name, error);
            }
        }

        loadedArchives++;
        updateStatus(
            `Loaded ${loadedArchives} of ${totalArchives} ZIP files | ${totalImages} images`
        );
    } catch (error) {
        console.error("ZIP loading error:", zipFilename, error);
        updateStatus(`Error loading ${zipFilename}. Continuing...`);
    }
}


// ==========================================
// 7. LOAD ALL ZIP FILES
// ==========================================

async function loadAllZips() {
    try {
        if (!gallery) {
            throw new Error("Gallery element #gallery not found.");
        }

        revokeAllObjectURLs();
        gallery.innerHTML = "";
        totalImages = 0;
        loadedArchives = 0;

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
            return;
        }

        totalArchives = archives.length;

        for (const archive of archives) {
            const zipFilename = typeof archive === "string"
                ? archive
                : archive?.name;

            if (!zipFilename) continue;
            await loadZip(zipFilename);
        }

        updateStatus(
            `Gallery loaded successfully! ${totalImages} images from ${loadedArchives} ZIP files.`
        );

        console.log("Gallery loading completed.");
        console.log("Total ZIP files:", totalArchives);
        console.log("Loaded ZIP files:", loadedArchives);
        console.log("Total images:", totalImages);
    } catch (error) {
        console.error("Gallery error:", error);
        updateStatus("Unable to load gallery. Please check zips.json and ZIP files.");
    }
}


// ==========================================
// 8. CLEAN UP OBJECT URLS
// ==========================================

window.addEventListener("beforeunload", revokeAllObjectURLs);


// ==========================================
// 9. START GALLERY
// ==========================================

document.addEventListener("DOMContentLoaded", loadAllZips);
