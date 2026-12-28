// ============================================ // IMAGE GALLERY // ============================================
const ZIP_FOLDER = “img/”; const ZIP_LIST_FILE = “zips.json”;
const gallery = document.getElementById(“gallery”); const statusElement = document.getElementById(“status”); const totalImagesElement = document.getElementById(“totalImages”);
const IMAGE_EXTENSIONS = /.(jpg|jpeg|png|gif|webp|bmp|avif)$/i;
let totalImages = 0; let totalZips = 0; let loadedZips = 0; let objectURLs = [];
// ============================================ // VALIDATE IMAGE FILES // ============================================
function isValidImage(filename) {
filename = filename.replace(/\\/g, "/");

const parts = filename.split("/");
const name = parts[parts.length - 1];

if (!name) return false;

// Ignore macOS metadata
if (name.startsWith("._")) return false;

if (name.startsWith(".")) return false;

if (parts.includes("__MACOSX")) return false;

if (parts.some(part => part.startsWith("."))) {
    return false;
}

return IMAGE_EXTENSIONS.test(name);
}
// ============================================ // UPDATE STATUS // ============================================
function updateStatus(message) {
if (statusElement) {
    statusElement.textContent = message;
}
}
// ============================================ // UPDATE IMAGE COUNT // ============================================
function updateCount() {
if (totalImagesElement) {
    totalImagesElement.textContent = totalImages;
}
}
// ============================================ // CREATE IMAGE CARD // ============================================
function createImageCard(filename, blob) {
const imageURL = URL.createObjectURL(blob);

objectURLs.push(imageURL);

const card = document.createElement("div");
card.className = "image-card";


// Image
const img = document.createElement("img");

img.src = imageURL;
img.alt = filename;
img.loading = "lazy";


// Footer
const footer = document.createElement("div");
footer.className = "image-footer";


// Filename
const name = document.createElement("span");

name.className = "image-name";
name.textContent = filename;


// Download button
const download = document.createElement("a");

download.href = imageURL;
download.download = filename;
download.className = "download-btn";
download.textContent = "Download";


// Assemble
footer.appendChild(name);
footer.appendChild(download);

card.appendChild(img);
card.appendChild(footer);

gallery.appendChild(card);

totalImages++;

updateCount();
}
// ============================================ // LOAD ZIP FILE // ============================================
async function loadZip(zipFilename) {
try {

    updateStatus("Loading " + zipFilename + "...");

    const zipURL = ZIP_FOLDER + encodeURIComponent(zipFilename);

    const response = await fetch(zipURL);

    if (!response.ok) {
        throw new Error("ZIP not found: " + zipFilename);
    }

    const zipBlob = await response.blob();

    const zip = await JSZip.loadAsync(zipBlob);


    // Get valid images only
    const imageEntries = Object.values(zip.files)
        .filter(entry => {

            return !entry.dir && isValidImage(entry.name);

        });


    // Sort images naturally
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


    // Extract images
    for (const entry of imageEntries) {

        try {

            const blob = await entry.async("blob");

            const filename = entry.name.split("/").pop();

            createImageCard(filename, blob);

        } catch (error) {

            console.error(
                "Image extraction error:",
                entry.name,
                error
            );

        }

    }

    loadedZips++;

    updateStatus(
        `Loaded ${loadedZips}/${totalZips} ZIP files | ${totalImages} images`
    );


} catch (error) {

    console.error(
        "ZIP loading error:",
        zipFilename,
        error
    );

}
}
// ============================================ // LOAD ALL ZIP FILES // ============================================
async function loadGallery() {
if (!gallery) {

    console.error("Gallery element #gallery not found.");

    return;

}

gallery.innerHTML = "";

totalImages = 0;
loadedZips = 0;

updateCount();

updateStatus("Loading ZIP list...");


try {

    const response = await fetch(
        ZIP_LIST_FILE + "?t=" + Date.now()
    );

    if (!response.ok) {
        throw new Error("Cannot load zips.json");
    }

    const data = await response.json();


    // Support both JSON formats
    const zipFiles = Array.isArray(data)
        ? data
        : (data.archives || data.zips || []);


    if (!Array.isArray(zipFiles) || zipFiles.length === 0) {

        updateStatus("No ZIP files found.");

        return;

    }


    totalZips = zipFiles.length;


    // Load all ZIP files
    for (const item of zipFiles) {

        const filename = typeof item === "string"
            ? item
            : item.name;

        if (!filename) continue;

        await loadZip(filename);

    }


    updateStatus(
        `Gallery loaded! ${totalImages} images found in ${loadedZips} ZIP files.`
    );


    console.log("Total ZIP files:", totalZips);
    console.log("Loaded ZIP files:", loadedZips);
    console.log("Total images:", totalImages);


} catch (error) {

    console.error("Gallery error:", error);

    updateStatus(
        "Unable to load gallery. Check zips.json."
    );

}
}
// ============================================ // CLEAN UP // ============================================
window.addEventListener(“beforeunload”, function() {
objectURLs.forEach(url => {

    URL.revokeObjectURL(url);

});
});
// ============================================ // START GALLERY // ============================================
if (document.readyState === “loading”) {
document.addEventListener("DOMContentLoaded", loadGallery);
} else {
loadGallery();
}
