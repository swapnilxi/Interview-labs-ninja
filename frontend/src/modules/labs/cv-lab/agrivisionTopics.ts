import type { CVTopic } from './types';

/** Offline fallback mirror of backend/modules/cv_lab/topics.json. Keep the two in sync. */
export const AGRIVISION_TOPICS: CVTopic[] = [
  {
    "id": "agri-sentinel-data",
    "name": "Sentinel-2 & Multispectral Image Foundations",
    "brief": "AgriVision AI: Sentinel-2 & Multispectral Image Foundations.",
    "category": "Remote Sensing & Geospatial CV",
    "difficulty": "Medium",
    "prerequisites": [
      "Image Basics & Representation"
    ],
    "subtopics": [
      {
        "id": "agri-sentinel-data-sentinel-bands",
        "name": "Sentinel-2 spectral bands and L2A reflectance",
        "brief": "Inspect B02, B03, B04 and B08; build a four-channel input and preserve metadata.",
        "content": "**AgriVision AI implementation:** Inspect B02, B03, B04 and B08; build a four-channel input and preserve metadata.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://sentiwiki.copernicus.eu/web/s2-mission"
      },
      {
        "id": "agri-sentinel-data-rasterio-window",
        "name": "Rasterio windows, CRS and resolution",
        "brief": "Read the 10 m tile T44RQQ in windows; inspect EPSG:32644 and avoid loading whole scenes.",
        "content": "**AgriVision AI implementation:** Read the 10 m tile T44RQQ in windows; inspect EPSG:32644 and avoid loading whole scenes.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://rasterio.readthedocs.io/en/stable/topics/windowed-rw.html"
      },
      {
        "id": "agri-sentinel-data-spectral-indices",
        "name": "NDVI, NDWI and spectral indices",
        "brief": "Compute vegetation and water indicators with zero-denominator handling; compare maps.",
        "content": "**AgriVision AI implementation:** Compute vegetation and water indicators with zero-denominator handling; compare maps.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      }
    ]
  },
  {
    "id": "agri-data-preparation",
    "name": "Geospatial Dataset Preparation",
    "brief": "AgriVision AI: Geospatial Dataset Preparation.",
    "category": "Remote Sensing & Geospatial CV",
    "difficulty": "Medium",
    "prerequisites": [
      "Sentinel-2 & Multispectral Image Foundations"
    ],
    "subtopics": [
      {
        "id": "agri-data-preparation-mask-design",
        "name": "Land-cover taxonomy and annotation masks",
        "brief": "Define crop, water and other classes; document unknown/ignore labels and label provenance.",
        "content": "**AgriVision AI implementation:** Define crop, water and other classes; document unknown/ignore labels and label provenance.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-data-preparation-alignment",
        "name": "Band and mask alignment",
        "brief": "Validate shape, affine transform, CRS and nodata; use nearest-neighbor for categorical labels.",
        "content": "**AgriVision AI implementation:** Validate shape, affine transform, CRS and nodata; use nearest-neighbor for categorical labels.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://rasterio.readthedocs.io/en/stable/topics/reproject.html"
      },
      {
        "id": "agri-data-preparation-patches",
        "name": "Patch extraction and spatial train/validation split",
        "brief": "Export paired patches and split by geographic block to prevent spatial leakage.",
        "content": "**AgriVision AI implementation:** Export paired patches and split by geographic block to prevent spatial leakage.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-data-preparation-normalization",
        "name": "Reflectance scaling and train-only normalization",
        "brief": "Compute statistics on training blocks only; persist per-band preprocessing.",
        "content": "**AgriVision AI implementation:** Compute statistics on training blocks only; persist per-band preprocessing.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      }
    ]
  },
  {
    "id": "agri-pytorch-pipeline",
    "name": "PyTorch Dataset & Segmentation Training Pipeline",
    "brief": "AgriVision AI: PyTorch Dataset & Segmentation Training Pipeline.",
    "category": "Segmentation Engineering",
    "difficulty": "Medium",
    "prerequisites": [
      "Geospatial Dataset Preparation",
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "agri-pytorch-pipeline-dataset",
        "name": "Multichannel Dataset and DataLoader",
        "brief": "Implement image [C,H,W] and mask [H,W] tensors, joint transforms and batched input.",
        "content": "**AgriVision AI implementation:** Implement image [C,H,W] and mask [H,W] tensors, joint transforms and batched input.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://pytorch.org/tutorials/beginner/basics/data_tutorial.html"
      },
      {
        "id": "agri-pytorch-pipeline-training-loop",
        "name": "Training loop, optimizer and checkpoints",
        "brief": "Implement forward/backward/validation, reproducibility and checkpoints for the MPS device.",
        "content": "**AgriVision AI implementation:** Implement forward/backward/validation, reproducibility and checkpoints for the MPS device.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-pytorch-pipeline-sanity-checks",
        "name": "Overfit a tiny batch and debug tensors",
        "brief": "Check logits, target dtype, class IDs and gradients before long training.",
        "content": "**AgriVision AI implementation:** Check logits, target dtype, class IDs and gradients before long training.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      }
    ]
  },
  {
    "id": "agri-unet-baseline",
    "name": "U-Net for Multispectral Semantic Segmentation",
    "brief": "AgriVision AI: U-Net for Multispectral Semantic Segmentation.",
    "category": "Segmentation Engineering",
    "difficulty": "Hard",
    "prerequisites": [
      "PyTorch Dataset & Segmentation Training Pipeline",
      "Semantic Segmentation"
    ],
    "subtopics": [
      {
        "id": "agri-unet-baseline-encoder-decoder",
        "name": "Encoder, decoder and skip connections",
        "brief": "Build a U-Net accepting four bands and outputting K class logits per pixel.",
        "content": "**AgriVision AI implementation:** Build a U-Net accepting four bands and outputting K class logits per pixel.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://arxiv.org/abs/1505.04597"
      },
      {
        "id": "agri-unet-baseline-shape-tracing",
        "name": "Trace receptive field and tensor dimensions",
        "brief": "Verify pooling, upsampling and concatenation; test odd-size inputs.",
        "content": "**AgriVision AI implementation:** Verify pooling, upsampling and concatenation; test odd-size inputs.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-unet-baseline-baseline",
        "name": "Train and document a baseline",
        "brief": "Run the first repeatable comparison on fixed geographic splits and record checkpoints.",
        "content": "**AgriVision AI implementation:** Run the first repeatable comparison on fixed geographic splits and record checkpoints.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      }
    ]
  },
  {
    "id": "agri-unet-variants",
    "name": "Advanced U-Net Architectures",
    "brief": "AgriVision AI: Advanced U-Net Architectures.",
    "category": "Segmentation Engineering",
    "difficulty": "Hard",
    "prerequisites": [
      "U-Net for Multispectral Semantic Segmentation"
    ],
    "subtopics": [
      {
        "id": "agri-unet-variants-unet-plus-plus",
        "name": "U-Net++ and nested skip pathways",
        "brief": "Implement dense skip paths and compare parameter count and validation mIoU.",
        "content": "**AgriVision AI implementation:** Implement dense skip paths and compare parameter count and validation mIoU.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://arxiv.org/abs/1807.10165"
      },
      {
        "id": "agri-unet-variants-residual-unet",
        "name": "Residual U-Net and gradient flow",
        "brief": "Replace convolution blocks with residual blocks; compare convergence and memory.",
        "content": "**AgriVision AI implementation:** Replace convolution blocks with residual blocks; compare convergence and memory.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-unet-variants-attention-unet",
        "name": "Attention U-Net and gated skip connections",
        "brief": "Implement attention gates; inspect crop and river boundary predictions.",
        "content": "**AgriVision AI implementation:** Implement attention gates; inspect crop and river boundary predictions.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://arxiv.org/abs/1804.03999"
      }
    ]
  },
  {
    "id": "agri-losses",
    "name": "Segmentation Loss Functions & Class Imbalance",
    "brief": "AgriVision AI: Segmentation Loss Functions & Class Imbalance.",
    "category": "Segmentation Engineering",
    "difficulty": "Hard",
    "prerequisites": [
      "U-Net for Multispectral Semantic Segmentation"
    ],
    "subtopics": [
      {
        "id": "agri-losses-cross-entropy",
        "name": "Pixel-wise Cross-Entropy and ignore_index",
        "brief": "Compare unweighted and weighted CE with valid class labels.",
        "content": "**AgriVision AI implementation:** Compare unweighted and weighted CE with valid class labels.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://pytorch.org/docs/stable/generated/torch.nn.CrossEntropyLoss.html"
      },
      {
        "id": "agri-losses-dice",
        "name": "Dice loss and combined CE + Dice",
        "brief": "Implement multiclass Dice with stable denominators and ignore-mask handling.",
        "content": "**AgriVision AI implementation:** Implement multiclass Dice with stable denominators and ignore-mask handling.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-losses-focal",
        "name": "Focal loss and rare-class recall",
        "brief": "Evaluate focal loss for underrepresented water or crop classes on fixed splits.",
        "content": "**AgriVision AI implementation:** Evaluate focal loss for underrepresented water or crop classes on fixed splits.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://arxiv.org/abs/1708.02002"
      }
    ]
  },
  {
    "id": "agri-evaluation",
    "name": "Segmentation Metrics & Error Analysis",
    "brief": "AgriVision AI: Segmentation Metrics & Error Analysis.",
    "category": "Segmentation Engineering",
    "difficulty": "Hard",
    "prerequisites": [
      "Segmentation Loss Functions & Class Imbalance"
    ],
    "subtopics": [
      {
        "id": "agri-evaluation-iou",
        "name": "Per-class IoU, mIoU, Dice and confusion matrix",
        "brief": "Compute masked metrics and define treatment of absent classes.",
        "content": "**AgriVision AI implementation:** Compute masked metrics and define treatment of absent classes.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-evaluation-spatial-validation",
        "name": "Spatial validation and leakage checks",
        "brief": "Evaluate held-out geographic blocks and audit distribution shifts.",
        "content": "**AgriVision AI implementation:** Evaluate held-out geographic blocks and audit distribution shifts.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-evaluation-qualitative",
        "name": "Prediction overlays and failure analysis",
        "brief": "Overlay ground truth and predictions; investigate boundaries, shadows and water errors.",
        "content": "**AgriVision AI implementation:** Overlay ground truth and predictions; investigate boundaries, shadows and water errors.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      }
    ]
  },
  {
    "id": "agri-inference",
    "name": "Large-Raster Inference & Map Outputs",
    "brief": "AgriVision AI: Large-Raster Inference & Map Outputs.",
    "category": "Geospatial ML Production",
    "difficulty": "Hard",
    "prerequisites": [
      "Segmentation Metrics & Error Analysis"
    ],
    "subtopics": [
      {
        "id": "agri-inference-sliding-window",
        "name": "Sliding-window inference and overlap blending",
        "brief": "Predict a full tile with overlapping patches and merge probabilities without seams.",
        "content": "**AgriVision AI implementation:** Predict a full tile with overlapping patches and merge probabilities without seams.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-inference-geotiff",
        "name": "Georeferenced class maps and confidence layers",
        "brief": "Write class IDs and confidence GeoTIFFs with source CRS and transform.",
        "content": "**AgriVision AI implementation:** Write class IDs and confidence GeoTIFFs with source CRS and transform.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project.",
        "sourceUrl": "https://rasterio.readthedocs.io/en/stable/topics/writing.html"
      },
      {
        "id": "agri-inference-area-estimation",
        "name": "Crop and water area estimates",
        "brief": "Use valid pixel counts and projected pixel area; communicate uncertainty and limitations.",
        "content": "**AgriVision AI implementation:** Use valid pixel counts and projected pixel area; communicate uncertainty and limitations.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      }
    ]
  },
  {
    "id": "agri-production",
    "name": "Serving & Monitoring Geospatial Vision Models",
    "brief": "AgriVision AI: Serving & Monitoring Geospatial Vision Models.",
    "category": "Geospatial ML Production",
    "difficulty": "Hard",
    "prerequisites": [
      "Large-Raster Inference & Map Outputs"
    ],
    "subtopics": [
      {
        "id": "agri-production-fastapi",
        "name": "FastAPI inference and artifact metadata",
        "brief": "Design jobs with validated raster inputs, model version and downloadable outputs.",
        "content": "**AgriVision AI implementation:** Design jobs with validated raster inputs, model version and downloadable outputs.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-production-map-ui",
        "name": "Interactive map overlay and model comparison",
        "brief": "Display predicted classes, confidence and model metrics in a frontend.",
        "content": "**AgriVision AI implementation:** Display predicted classes, confidence and model metrics in a frontend.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      },
      {
        "id": "agri-production-operational",
        "name": "Latency, memory, drift and reproducibility",
        "brief": "Benchmark on MPS/CPU and monitor seasonal/domain shifts; record data and model versions.",
        "content": "**AgriVision AI implementation:** Benchmark on MPS/CPU and monitor seasonal/domain shifts; record data and model versions.\n\n**Deliverable:** Record the implementation, validation evidence and trade-offs in your AgriVision project."
      }
    ]
  }
];
