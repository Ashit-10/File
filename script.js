"use strict";

const ZIP_FOLDER = "img/";

const EXTENSIONS = [
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".bmp",
    ".avif",
    ".tif",
    ".tiff"
];

const gallery = document.getElementById("gallery");
const statusBox = document.getElementById("status");

const objectURLs = [];

function setStatus(message) {
    statusBox.textContent = message;
}

function isImage(filename) {

    const name = filename.toLowerCase();

    return EXTENSIONS.some(ext =>
        name.endsWith(ext)
    );

}

function naturalSort(a, b) {

    return a.name.localeCompare(
        b.name,
        undefined,
        {
            numeric: true,
            sensitivity: "base"
        }
    );

}

function createCard(filename, blob) {

    const url = URL.createObjectURL(blob);

    objectURLs.push(url);

    const name = filename.split("/").pop();

    const card = document.createElement("div");

    card.className = "card";

    const img = document.createElement("img");

    img.src = url;

    img.alt = name;

    img.loading = "lazy";

    img.className = "preview";

    const details = document.createElement("div");

    details.className = "details";

    const label = document.createElement("span");

    label.className = "filename";

    label.textContent = name;

    label.title = name;

    const download = document.createElement("a");

    download.href = url;

    download.download = name;

    download.className = "download";

    download.textContent = "Download";

    details.appendChild(label);

    details.appendChild(download);

    card.appendChild(img);

    card.appendChild(details);

    gallery.appendChild(card);

}

async function loadGallery() {

    try {

        if (typeof JSZip === "undefined") {
            throw new Error("JSZip library failed to load.");
        }

        // Read ZIP list
        setStatus("Reading ZIP list...");

        const listResponse = await fetch("zips.json");

        if (!listResponse.ok) {
            throw new Error("Cannot load zips.json");
        }

        const data = await listResponse.json();

        const archives = data.archives || [];

        if (archives.length === 0) {

            setStatus("No ZIP files configured.");

            return;

        }

        let totalImages = 0;

        // Process every ZIP
        for (let i = 0; i < archives.length; i++) {

            const zipName = archives[i];

            setStatus(
                `Downloading ${zipName} (${i + 1}/${archives.length})...`
            );

            const response = await fetch(
                ZIP_FOLDER + encodeURIComponent(zipName)
            );

            if (!response.ok) {

                console.error("Failed ZIP:", zipName);

                continue;

            }

            const zipBlob = await response.blob();

            setStatus(`Extracting ${zipName}...`);

            const zip = await JSZip.loadAsync(zipBlob);

            const imageFiles = Object.values(zip.files)

                .filter(file =>
                    !file.dir && isImage(file.name)
                )

                .sort(naturalSort);

            // Extract images
            for (const file of imageFiles) {

                const blob = await file.async("blob");

                createCard(file.name, blob);

                totalImages++;

                setStatus(
                    `Loaded ${totalImages} images...`
                );

            }

        }

        setStatus(
            `Completed! ${totalImages} images loaded from ${archives.length} ZIP archives.`
        );

    }

    catch (error) {

        console.error(error);

        setStatus(error.message);

    }

}

window.addEventListener("beforeunload", () => {

    objectURLs.forEach(url => {
        URL.revokeObjectURL(url);
    });

});

loadGallery();
