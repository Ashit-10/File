// ==========================================
// IMAGE GALLERY - COMPLETE SCRIPT.JS
// ==========================================

// Configuration
const ZIP_FOLDER = "img/";
const ZIP_LIST_FILE = "zips.json";

// Supported image formats
const IMAGE_EXTENSIONS = /\.(jpg|jpeg|png|gif|webp|bmp|avif)$/i;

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
// 2. CHECK VALID IMAGE FILES
// ==========================================

function isValidImage(filename) {

    // Convert Windows paths to normal paths
    filename = filename.replace(/\\/g, "/");

    const parts = filename.split("/");
    const name = parts[parts.length - 1];

    // Ignore empty filenames
    if (!name) return false;

    // Ignore AppleDouble metadata files
    if (name.startsWith("._")) return false;

    // Ignore hidden files
    if (name.startsWith(".")) return false;

    // Ignore macOS metadata folders
    if (parts.includes("__MACOSX")) return false;

    // Ignore other hidden folders
    if (parts.some(part => part.startsWith("."))) {
        return false;
    }

    // Only allow image extensions
    return IMAGE_EXTENSIONS.test(name);

}


// ==========================================
// 3. CREATE IMAGE CARD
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


    // Image footer
    const footer = document.createElement("div");

    footer.className = "image-footer";


    // Filename
    const name = document.createElement("span");

    name.className = "image-name";
    name.textContent = filename;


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
// 4. SORT IMAGES NATURALLY
// ==========================================

function sortImages(images) {

    return images.sort((a, b) => {

        return a.localeCompare(
            b,
            undefined,
            {
                numeric: true,
                sensitivity: "base"
            }
        );

    });

}


// ==========================================
// 5. LOAD IMAGES FROM ZIP
// ==========================================

async function loadZip(zipFilename) {

    try {

        const zipURL = ZIP_FOLDER +
            encodeURIComponent(zipFilename);

        updateStatus(
            `Loading ${zipFilename}...`
        );


        // Fetch ZIP file
        const response = await fetch(zipURL);

        if (!response.ok) {

            throw new Error(
                `Failed to load ${zipFilename}: ${response.status}`
            );

        }


        // Read ZIP
        const zipBlob = await response.blob();

        const zip = await JSZip.loadAsync(zipBlob);


        // Collect valid image entries
        let imageEntries = Object.values(zip.files).filter(entry => {

            return !entry.dir && isValidImage(entry.name);

        });


        // Sort image filenames
        imageEntries.sort((a, b) => {

            return a.name.localeCompare(
                b.name,
                undefined,
                {
                    numeric: true,
                    sensitivity: "base"
                }
            );

        });


        // Extract images sequentially
        for (const entry of imageEntries) {

            try {

                const blob = await entry.async("blob");

                const filename = entry.name.split("/").pop();

                createImageCard(filename, blob);

            } catch (error) {

                console.error(
                    "Image extraction failed:",
                    entry.name,
                    error
                );

            }

        }


        loadedArchives++;

        updateStatus(
            `Loaded ${loadedArchives} of ${totalArchives} ZIP files | ${totalImages} images`
        );


    } catch (error) {

        console.error(
            "ZIP loading error:",
            zipFilename,
            error
        );

        updateStatus(
            `Error loading ${zipFilename}. Continuing...`
        );

    }

}


// ==========================================
// 6. LOAD ALL ZIP FILES
// ==========================================

async function loadAllZips() {

    try {

        if (!gallery) {

            throw new Error(
                "Gallery element #gallery not found."
            );

        }


        gallery.innerHTML = "";

        totalImages = 0;
        loadedArchives = 0;


        updateStatus("Loading ZIP list...");


        // Fetch ZIP list
        const response = await fetch(
            ZIP_LIST_FILE + "?t=" + Date.now()
        );


        if (!response.ok) {

            throw new Error(
                "Could not load zips.json"
            );

        }


        const data = await response.json();


        // Read ZIP filenames
        const archives = Array.isArray(data)
            ? data
            : (data.archives || data.zips || []);


        if (!Array.isArray(archives) || archives.length === 0) {

            updateStatus("No ZIP files found.");

            return;

        }


        totalArchives = archives.length;


        // Load every ZIP sequentially
        for (const archive of archives) {

            const zipFilename = typeof archive === "string"
                ? archive
                : archive.name;

            if (!zipFilename) continue;

            await loadZip(zipFilename);

        }


        // Final status
        updateStatus(
            `Gallery loaded successfully! ${totalImages} images from ${loadedArchives} ZIP files.`
        );


        console.log("Gallery loading completed.");

        console.log("Total ZIP files:", totalArchives);

        console.log("Loaded ZIP files:", loadedArchives);

        console.log("Total images:", totalImages);


    } catch (error) {

        console.error(
            "Gallery error:",
            error
        );

        updateStatus(
            "Unable to load gallery. Please check zips.json and ZIP files."
        );

    }

}


// ==========================================
// 7. CLEAN UP OBJECT URLS
// ==========================================

window.addEventListener("beforeunload", function () {

    objectURLs.forEach(url => {

        URL.revokeObjectURL(url);

    });

});


// ==========================================
// 8. START GALLERY
// ==========================================

document.addEventListener(
    "DOMContentLoaded",
    loadAllZips
);
