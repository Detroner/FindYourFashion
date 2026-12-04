# FindYourFashion

Upload an outfit photo, segment individual clothing pieces with AI, highlight the selected garment directly on the full photo, and find where to buy matching items across 25 Indian fashion and streetwear stores.

## Features

- **Full Photo Upload & Swap**: Drag and drop or click to upload an outfit photo, preview it full-size, and remove/re-upload a new photo anytime.
- **AI Garment Segmentation**: Uses [`mattmdjaga/segformer_b2_clothes`](https://huggingface.co/mattmdjaga/segformer_b2_clothes) via FastAPI to detect clothing parts (`Hat`, `Sunglasses`, `Upper-clothes`, `Skirt`, `Pants`, `Dress`, `Belt`, `Left-shoe`, `Right-shoe`, `Bag`, `Scarf`).
- **Whole-Image Spotlight Highlight**: Selecting a garment pill keeps the full outfit photo visible, smoothly transitions a spotlight highlight onto the selected piece, and auto-scrolls to the shopping results.
- **25 Indian Stores + Store Filters**: Searches Google Cloud Vision `WEB_DETECTION` and filters matches across 25 Indian fashion and streetwear retailers, with a Google Shopping India fallback when no direct store match is found.

## Tech Stack

- **Frontend**: HTML, CSS, Vanilla JavaScript, [Anime.js](https://animejs.com/)
- **Backend API**: Node.js, Express, Multer, Google Cloud Vision API (`WEB_DETECTION`)
- **Segmentation Service**: Python, FastAPI, Uvicorn, Hugging Face `transformers`, PyTorch, Pillow, NumPy

## Project Structure

```text
FindYourFashion/
├── public/
│   └── index.html       # Frontend UI (upload preview, garment pills, spotlight highlight, store results)
├── main.py              # FastAPI service running SegFormer clothing segmentation
├── server.js            # Express server handling /api/segment and /api/search
├── package.json         # Node.js dependencies and start script
├── requirements.txt     # Python dependencies
└── README.md