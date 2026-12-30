import type { CVTopic } from './types';

/** Mirror of backend/modules/cv_lab/topics.json; checked by seed regression test. */
export const TOPICS: CVTopic[] = [
  {
    "id": "image-basics",
    "name": "Image Basics & Representation",
    "brief": "Learn pixels, channels, and basic operations with OpenCV.",
    "category": "Fundamentals",
    "difficulty": "Easy",
    "prerequisites": [
      "Basic Python",
      "NumPy"
    ],
    "subtopics": [
      {
        "id": "cv-pixels",
        "name": "Pixels, Channels, Color Spaces (RGB, HSV, LAB)",
        "brief": "Understanding how images are represented in memory."
      },
      {
        "id": "cv-io",
        "name": "Image Reading, Writing, Display with OpenCV",
        "brief": "Loading, displaying, and saving images using cv2."
      },
      {
        "id": "cv-transforms",
        "name": "Image Resizing, Cropping, Rotation",
        "brief": "Primary geometric manipulation operations."
      }
    ]
  },
  {
    "id": "filtering-convolution",
    "name": "Image Filtering & Convolution",
    "brief": "Understand spatial filtering and kernel-based image convolution.",
    "category": "Classical CV",
    "difficulty": "Easy",
    "prerequisites": [
      "Image Basics",
      "2D Convolution Math"
    ],
    "subtopics": [
      {
        "id": "cv-kernels",
        "name": "Kernels & Convolution Operation",
        "brief": "Mathematical concept of moving a kernel over an image."
      },
      {
        "id": "cv-blurs",
        "name": "Gaussian Blur & Box Blur",
        "brief": "Image smoothing techniques and low-pass filtering."
      },
      {
        "id": "cv-sharpen",
        "name": "Sharpening Filters",
        "brief": "Enhancing image high-frequency details."
      }
    ]
  },
  {
    "id": "thresholding-binarization",
    "name": "Thresholding & Binarization",
    "brief": "Convert grayscale images to binary using global or local thresholding.",
    "category": "Classical CV",
    "difficulty": "Easy",
    "prerequisites": [
      "Image Basics"
    ],
    "subtopics": [
      {
        "id": "cv-otsu",
        "name": "Global Thresholding (Otsu's Method)",
        "brief": "Automatic thresholding based on bimodal histograms."
      },
      {
        "id": "cv-adaptive-thresh",
        "name": "Adaptive Thresholding",
        "brief": "Local binarization under uneven lighting conditions."
      },
      {
        "id": "cv-color-mask",
        "name": "Color-based Segmentation (HSV masking)",
        "brief": "Isolating colored objects in HSV color space."
      }
    ]
  },
  {
    "id": "edge-detection",
    "name": "Edge Detection",
    "brief": "Detect spatial boundaries and high-contrast lines in images.",
    "category": "Classical CV",
    "difficulty": "Easy-Medium",
    "prerequisites": [
      "Filtering & Convolution"
    ],
    "subtopics": [
      {
        "id": "cv-gradients",
        "name": "Sobel & Laplacian Operators",
        "brief": "Calculating first and second order spatial derivatives."
      },
      {
        "id": "cv-canny",
        "name": "Canny Edge Detection",
        "brief": "Multi-stage edge detector with hysteresis thresholding."
      },
      {
        "id": "cv-edge-realworld",
        "name": "Edge Detection for Real-World Images",
        "brief": "Handling noise and scaling parameter adjustments."
      }
    ]
  },
  {
    "id": "morphological",
    "name": "Morphological Operations",
    "brief": "Perform mathematical morphology on binary shapes.",
    "category": "Classical CV",
    "difficulty": "Easy",
    "prerequisites": [
      "Thresholding & Binarization"
    ],
    "subtopics": [
      {
        "id": "cv-erosion-dilation",
        "name": "Erosion, Dilation",
        "brief": "Shrinking or expanding binary shapes."
      },
      {
        "id": "cv-open-close",
        "name": "Opening, Closing",
        "brief": "Opening and closing operations."
      },
      {
        "id": "cv-morph-noise",
        "name": "Morphological Noise Removal",
        "brief": "Combining operators to isolate structures."
      }
    ]
  },
  {
    "id": "contour-detection",
    "name": "Contour Detection & Shape Analysis",
    "brief": "Find, analyze, and classify geometric boundaries in binary images.",
    "category": "Classical CV",
    "difficulty": "Medium",
    "prerequisites": [
      "Thresholding & Binarization",
      "Edge Detection"
    ],
    "subtopics": [
      {
        "id": "cv-find-contours",
        "name": "Finding & Drawing Contours",
        "brief": "Extracting curves representing boundaries."
      },
      {
        "id": "cv-contour-props",
        "name": "Contour Properties (area, perimeter, bounding box)",
        "brief": "Computing geometric indicators of a contour."
      },
      {
        "id": "cv-shape-class",
        "name": "Shape Classification using Contours",
        "brief": "Sorting contours by circularity or aspect ratio."
      }
    ]
  },
  {
    "id": "feature-detection",
    "name": "Feature Detection & Matching",
    "brief": "Detect robust keypoints and associate them across multiple viewpoints.",
    "category": "Classical CV",
    "difficulty": "Medium",
    "prerequisites": [
      "Filtering & Convolution",
      "Linear Algebra"
    ],
    "subtopics": [
      {
        "id": "cv-harris",
        "name": "Harris Corner Detection",
        "brief": "Detecting corners based on local intensity changes."
      },
      {
        "id": "cv-orb",
        "name": "ORB Feature Detector",
        "brief": "Fast, scale-invariant binary feature keypoint descriptor."
      },
      {
        "id": "cv-matcher",
        "name": "Feature Matching between Images (BFMatcher)",
        "brief": "Associating keypoint descriptions using Hamming distance."
      }
    ]
  },
  {
    "id": "histogram-analysis",
    "name": "Histogram Analysis",
    "brief": "Analyze global color distribution and improve contrast.",
    "category": "Classical CV",
    "difficulty": "Easy-Medium",
    "prerequisites": [
      "Image Basics"
    ],
    "subtopics": [
      {
        "id": "cv-hist-compute",
        "name": "Histogram Computation & Visualization",
        "brief": "Counting pixel frequency per intensity value."
      },
      {
        "id": "cv-clahe",
        "name": "Histogram Equalization (CLAHE)",
        "brief": "Contrast adjustment and adaptive equalization."
      },
      {
        "id": "cv-backprojection",
        "name": "Histogram Backprojection",
        "brief": "Finding regions matching a model color template."
      }
    ]
  },
  {
    "id": "geometric-homography",
    "name": "Geometric Transformations & Homography",
    "brief": "Project image viewpoints onto planes using linear maps.",
    "category": "Classical CV",
    "difficulty": "Medium",
    "prerequisites": [
      "Linear Algebra"
    ],
    "subtopics": [
      {
        "id": "cv-affine",
        "name": "Affine Transformations",
        "brief": "Scale, translation, rotation using 2x3 matrices."
      },
      {
        "id": "cv-perspective",
        "name": "Perspective Transform (Bird's Eye View)",
        "brief": "Warping perspective using 3x3 matrices."
      },
      {
        "id": "cv-ransac",
        "name": "Homography Estimation with RANSAC",
        "brief": "Calculating projection matrices under outlier noise."
      }
    ]
  },
  {
    "id": "template-matching",
    "name": "Template Matching & Object Localization",
    "brief": "Search for matches to a smaller reference image within a scene.",
    "category": "Classical CV",
    "difficulty": "Medium",
    "prerequisites": [
      "Filtering & Convolution"
    ],
    "subtopics": [
      {
        "id": "cv-tm-methods",
        "name": "Template Matching Methods",
        "brief": "Comparing normalized cross-correlation and squared diffs."
      },
      {
        "id": "cv-tm-multiscale",
        "name": "Multi-scale Template Matching",
        "brief": "Matching template over a range of resolution scales."
      },
      {
        "id": "cv-tm-limits",
        "name": "Limitations & When to Use",
        "brief": "Sensitivity to scale, rotation, and illumination."
      }
    ]
  },
  {
    "id": "optical-flow",
    "name": "Optical Flow & Motion Estimation",
    "brief": "Track pixel displacements across video frames.",
    "category": "Classical CV",
    "difficulty": "Medium-Hard",
    "prerequisites": [
      "Filtering & Convolution",
      "Calculus"
    ],
    "subtopics": [
      {
        "id": "cv-lucas-kanade",
        "name": "Lucas-Kanade Optical Flow",
        "brief": "Sparse feature tracking over consecutive frames."
      },
      {
        "id": "cv-farneback",
        "name": "Dense Optical Flow (Farneback)",
        "brief": "Calculating displacement vectors for all pixels."
      },
      {
        "id": "cv-motion-tracking",
        "name": "Motion Detection & Tracking Applications",
        "brief": "Background subtraction and trajectory tracking."
      }
    ]
  },
  {
    "id": "image-segmentation-classical",
    "name": "Image Segmentation (Classical)",
    "brief": "Divide an image into semantic regions using classical algorithms.",
    "category": "Classical CV",
    "difficulty": "Medium",
    "prerequisites": [
      "Contour Detection"
    ],
    "subtopics": [
      {
        "id": "cv-watershed",
        "name": "Watershed Algorithm",
        "brief": "Marker-based image segmentation using topographies."
      },
      {
        "id": "cv-grabcut",
        "name": "GrabCut",
        "brief": "Interactive foreground extraction using graph cuts."
      },
      {
        "id": "cv-meanshift",
        "name": "Mean Shift Segmentation",
        "brief": "Clustering pixel colors to partition regions."
      }
    ]
  },
  {
    "id": "camera-calibration-stereo",
    "name": "Camera Calibration & Stereo Vision",
    "brief": "Extract depth maps and spatial coordinates using multi-camera layouts.",
    "category": "Geometry & Stereo",
    "difficulty": "Hard",
    "prerequisites": [
      "Linear Algebra",
      "Geometric Transformations & Homography"
    ],
    "subtopics": [
      {
        "id": "cv-params",
        "name": "Intrinsic & Extrinsic Parameters",
        "brief": "Camera focal length, principal point, pose matrices."
      },
      {
        "id": "cv-chessboard",
        "name": "Chessboard Calibration",
        "brief": "Estimating distortion coefficients via targets."
      },
      {
        "id": "cv-depth-maps",
        "name": "Stereo Matching & Depth Maps",
        "brief": "Triangulating disparity values between stereo cameras."
      }
    ]
  },
  {
    "id": "intro-cnn",
    "name": "Introduction to CNNs",
    "brief": "Understand the layers, math, and operations of convolutional nets.",
    "category": "Deep Learning",
    "difficulty": "Medium",
    "prerequisites": [
      "Python & PyTorch",
      "Linear Algebra",
      "Calculus"
    ],
    "subtopics": [
      {
        "id": "cv-layers",
        "name": "Convolution, Pooling, Stride, Padding",
        "brief": "Core components of convolutional neural layers."
      },
      {
        "id": "cv-cnn-scratch",
        "name": "Building a CNN from Scratch (PyTorch)",
        "brief": "Assembling layers into a network model in PyTorch."
      },
      {
        "id": "cv-cifar",
        "name": "Training on CIFAR-10",
        "brief": "Running a complete image classification training cycle."
      }
    ]
  },
  {
    "id": "transfer-learning",
    "name": "Transfer Learning & Fine-Tuning",
    "brief": "Adapt large pretrained networks to target datasets.",
    "category": "Deep Learning",
    "difficulty": "Medium",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-pretrained",
        "name": "Using Pretrained Models (ResNet, EfficientNet)",
        "brief": "Loading model weights pre-trained on ImageNet."
      },
      {
        "id": "cv-fe-vs-ft",
        "name": "Feature Extraction vs Fine-Tuning",
        "brief": "Freezing backbone weights vs full tuning."
      },
      {
        "id": "cv-custom-pipeline",
        "name": "Custom Dataset Training Pipeline",
        "brief": "Custom PyTorch Dataset and DataLoader design."
      }
    ]
  },
  {
    "id": "classification-architectures",
    "name": "Image Classification Architectures",
    "brief": "Trace SOTA backbone structures and design evolutions.",
    "category": "Deep Learning",
    "difficulty": "Medium-Hard",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-archs-evolution",
        "name": "LeNet -> AlexNet -> VGG (evolution)",
        "brief": "Timeline of early CNN architectures."
      },
      {
        "id": "cv-resnet",
        "name": "ResNet & Skip Connections",
        "brief": "Gradient flow optimization via residual blocks."
      },
      {
        "id": "cv-efficientnet",
        "name": "EfficientNet & Compound Scaling",
        "brief": "Compound scaling of width, depth and resolution."
      }
    ]
  },
  {
    "id": "yolo-object-detection",
    "name": "Object Detection with YOLO",
    "brief": "Train and deploy single-stage real-time object detectors.",
    "category": "Deep Learning",
    "difficulty": "Medium-Hard",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-yolo-how",
        "name": "YOLO Architecture & How It Works",
        "brief": "Grid-based object detection strategy."
      },
      {
        "id": "cv-yolo-train",
        "name": "YOLOv8 Training on Custom Dataset",
        "brief": "Preparing bounding box labels and running ultralytics."
      },
      {
        "id": "cv-yolo-deploy",
        "name": "Real-Time Detection Deployment",
        "brief": "Exporting YOLO models to running scripts."
      }
    ]
  },
  {
    "id": "two-stage-object-detection",
    "name": "Object Detection (Two-Stage)",
    "brief": "Understand region-proposal and anchor-based detector networks.",
    "category": "Deep Learning",
    "difficulty": "Hard",
    "prerequisites": [
      "Introduction to CNNs",
      "Object Detection with YOLO"
    ],
    "subtopics": [
      {
        "id": "cv-rcnn-evolution",
        "name": "R-CNN -> Fast R-CNN -> Faster R-CNN",
        "brief": "History of region proposal architectures."
      },
      {
        "id": "cv-rpn",
        "name": "Region Proposal Networks",
        "brief": "Directing CNN model attention to candidates."
      },
      {
        "id": "cv-det-metrics",
        "name": "Anchor Boxes, IoU, NMS, mAP Metrics",
        "brief": "Object detection evaluation criteria."
      }
    ]
  },
  {
    "id": "semantic-segmentation",
    "name": "Semantic Segmentation",
    "brief": "Classify every pixel in an image to a semantic class.",
    "category": "Deep Learning",
    "difficulty": "Hard",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-fcn",
        "name": "Fully Convolutional Networks (FCN)",
        "brief": "Replacing linear classifier layers with conv layers."
      },
      {
        "id": "cv-unet",
        "name": "U-Net Architecture & Medical Imaging",
        "brief": "Symmetrical contracting and expanding paths."
      },
      {
        "id": "cv-deeplab",
        "name": "DeepLabV3+ & Atrous Convolution",
        "brief": "Capturing context using dilated kernels."
      }
    ]
  },
  {
    "id": "instance-segmentation",
    "name": "Instance Segmentation",
    "brief": "Identify, segment, and separate individual objects in scenes.",
    "category": "Deep Learning",
    "difficulty": "Hard",
    "prerequisites": [
      "Object Detection (Two-Stage)",
      "Semantic Segmentation"
    ],
    "subtopics": [
      {
        "id": "cv-mask-rcnn",
        "name": "Mask R-CNN Architecture",
        "brief": "Adding a mask projection head to Faster R-CNN."
      },
      {
        "id": "cv-panoptic",
        "name": "Panoptic Segmentation",
        "brief": "Fusing background stuff and foreground things."
      },
      {
        "id": "cv-sam",
        "name": "Segment Anything Model (SAM)",
        "brief": "Promptable visual foundation segmentation models."
      }
    ]
  },
  {
    "id": "gans",
    "name": "GANs (Generative Adversarial Networks)",
    "brief": "Train adversarial generator and discriminator models.",
    "category": "Generative AI",
    "difficulty": "Hard",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-gan-loop",
        "name": "GAN Fundamentals & Training Loop",
        "brief": "Minimax optimization of generator vs discriminator."
      },
      {
        "id": "cv-dcgan",
        "name": "DCGAN Implementation",
        "brief": "Using transpose convolutions to synthesize images."
      },
      {
        "id": "cv-cyclegan",
        "name": "CycleGAN (Unpaired Image Translation)",
        "brief": "Mapping styles across unaligned image sets."
      }
    ]
  },
  {
    "id": "diffusion-models",
    "name": "Diffusion Models",
    "brief": "Generate high-fidelity images using denoising probability paths.",
    "category": "Generative AI",
    "difficulty": "Hard",
    "prerequisites": [
      "Semantic Segmentation",
      "Probability & Calculus"
    ],
    "subtopics": [
      {
        "id": "cv-ddpm",
        "name": "DDPM (Denoising Diffusion Probabilistic Models)",
        "brief": "Forward noise addition and backward denoising loops."
      },
      {
        "id": "cv-stable-diff",
        "name": "Stable Diffusion Architecture",
        "brief": "Latent diffusion inside encoded vector spaces."
      },
      {
        "id": "cv-controlnet",
        "name": "Controlnet & Guided Generation",
        "brief": "Injecting spatial conditions into U-Net paths."
      }
    ]
  },
  {
    "id": "vit",
    "name": "Vision Transformers (ViT)",
    "brief": "Apply self-attention mechanisms directly to image patch sequences.",
    "category": "Transformers & Attention",
    "difficulty": "Hard",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-vit-attn",
        "name": "Self-Attention for Images",
        "brief": "Computing query-key similarity matrices over patches."
      },
      {
        "id": "cv-vit-patches",
        "name": "ViT Architecture & Patch Embeddings",
        "brief": "Flattening 16x16 pixels into token vectors."
      },
      {
        "id": "cv-swin",
        "name": "Swin Transformer & Hierarchical Features",
        "brief": "Shifted window attention to reduce complexity."
      }
    ]
  },
  {
    "id": "clip-multimodal",
    "name": "CLIP & Multimodal Vision",
    "brief": "Align text and image embeddings in shared contrastive spaces.",
    "category": "Transformers & Attention",
    "difficulty": "Hard",
    "prerequisites": [
      "Vision Transformers (ViT)"
    ],
    "subtopics": [
      {
        "id": "cv-clip-contrastive",
        "name": "Contrastive Learning for Vision-Language",
        "brief": "Aligning matched image-text pairs in a batch."
      },
      {
        "id": "cv-clip-zeroshot",
        "name": "Zero-Shot Classification with CLIP",
        "brief": "Predicting image labels via dynamic text prompts."
      },
      {
        "id": "cv-clip-search",
        "name": "Building a CLIP-based Image Search",
        "brief": "Searching visual databases using natural language."
      }
    ]
  },
  {
    "id": "video-understanding",
    "name": "Video Understanding",
    "brief": "Analyze temporal transitions and track objects across frames.",
    "category": "Deep Learning",
    "difficulty": "Medium-Hard",
    "prerequisites": [
      "Introduction to CNNs",
      "Optical Flow & Motion Estimation"
    ],
    "subtopics": [
      {
        "id": "cv-video-io",
        "name": "Frame Extraction & Video Processing",
        "brief": "Handling video stream ingestion and encoding."
      },
      {
        "id": "cv-tracking",
        "name": "Object Tracking (DeepSORT, ByteTrack)",
        "brief": "Kalman filters and embedding associations."
      },
      {
        "id": "cv-action-rec",
        "name": "Action Recognition (SlowFast, I3D)",
        "brief": "Extracting features across spatial and temporal dimensions."
      }
    ]
  },
  {
    "id": "face-detection-recognition",
    "name": "Face Detection & Recognition",
    "brief": "Detect human faces and associate them with identities.",
    "category": "Deep Learning",
    "difficulty": "Medium",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-classical-face",
        "name": "Haar Cascades & HOG Detectors",
        "brief": "Early face boundary detection heuristics."
      },
      {
        "id": "cv-mtcnn",
        "name": "MTCNN & RetinaFace",
        "brief": "Cascade deep networks for boundary localization."
      },
      {
        "id": "cv-facenet",
        "name": "FaceNet Embeddings & Face Matching",
        "brief": "Learning facial feature vectors using triplet loss."
      }
    ]
  },
  {
    "id": "ocr-document-analysis",
    "name": "OCR & Document Analysis",
    "brief": "Segment layout boundaries and read character symbols in documents.",
    "category": "Deep Learning",
    "difficulty": "Medium",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-tesseract",
        "name": "Tesseract OCR Pipeline",
        "brief": "Text detection and character recognition pipeline."
      },
      {
        "id": "cv-scene-text",
        "name": "Scene Text Detection (EAST, CRAFT)",
        "brief": "Finding dynamic text rotated in natural scenes."
      },
      {
        "id": "cv-layout-analysis",
        "name": "Document Layout Analysis",
        "brief": "Parsing sections, tables, and paragraphs."
      }
    ]
  },
  {
    "id": "pose-estimation",
    "name": "Pose Estimation",
    "brief": "Track human joint coordinates and body postures.",
    "category": "Deep Learning",
    "difficulty": "Medium-Hard",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-mediapipe",
        "name": "OpenPose & MediaPipe",
        "brief": "Real-time keypoint extraction pipelines."
      },
      {
        "id": "cv-hrnet",
        "name": "HRNet Architecture",
        "brief": "Preserving high-resolution features across network pipelines."
      },
      {
        "id": "cv-pose-apps",
        "name": "Applications: Fitness, AR, Sign Language",
        "brief": "Interpreting joint coordinates for motion logic."
      }
    ]
  },
  {
    "id": "3d-vision-depth",
    "name": "3D Vision & Depth Estimation",
    "brief": "Generate point clouds and estimate scene depth from 2D views.",
    "category": "Geometry & Stereo",
    "difficulty": "Hard",
    "prerequisites": [
      "Camera Calibration & Stereo Vision"
    ],
    "subtopics": [
      {
        "id": "cv-mono-depth",
        "name": "Monocular Depth Estimation (MiDaS)",
        "brief": "Predicting relative depth from a single camera frame."
      },
      {
        "id": "cv-point-clouds",
        "name": "Point Clouds & PointNet",
        "brief": "Processing unordered collections of 3D spatial points."
      },
      {
        "id": "cv-nerf",
        "name": "NeRF (Neural Radiance Fields)",
        "brief": "Synthesizing views using neural implicit representations."
      }
    ]
  },
  {
    "id": "model-deployment-vision",
    "name": "Model Deployment for Vision",
    "brief": "Optimize and compile neural backbones for target runtimes.",
    "category": "MLOps",
    "difficulty": "Medium",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-onnx",
        "name": "ONNX Export & Optimization",
        "brief": "Translating PyTorch models to dynamic computation graphs."
      },
      {
        "id": "cv-tensorrt",
        "name": "TensorRT & OpenVINO",
        "brief": "Compiling models for Nvidia or Intel silicon layers."
      },
      {
        "id": "cv-edge-deploy",
        "name": "Edge Deployment (Jetson Nano, Mobile)",
        "brief": "Deploying models inside resource-constrained environments."
      }
    ]
  },
  {
    "id": "data-augmentation-tricks",
    "name": "Data Augmentation & Training Tricks",
    "brief": "Increase dataset variety and optimize model robustness.",
    "category": "Deep Learning",
    "difficulty": "Easy-Medium",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-albumentations",
        "name": "Albumentations Library",
        "brief": "Creating fast, pixel-level bounding box augmentations."
      },
      {
        "id": "cv-aug-mix",
        "name": "Mixup, Cutout, CutMix",
        "brief": "Creating synthetic linear combination images."
      },
      {
        "id": "cv-class-imbalance",
        "name": "Handling Class Imbalance",
        "brief": "Focal Loss and weighted sample strategies."
      }
    ]
  },
  {
    "id": "adversarial-robustness",
    "name": "Adversarial Attacks & Robustness",
    "brief": "Deconstruct models using adversarial perturbations and defend them.",
    "category": "Deep Learning",
    "difficulty": "Hard",
    "prerequisites": [
      "Introduction to CNNs",
      "Calculus (gradients)"
    ],
    "subtopics": [
      {
        "id": "cv-attacks",
        "name": "FGSM & PGD Attacks",
        "brief": "Synthesizing input perturbations along loss gradients."
      },
      {
        "id": "cv-adv-training",
        "name": "Adversarial Training",
        "brief": "Injecting perturbed inputs into training loops."
      },
      {
        "id": "cv-robustness-eval",
        "name": "Model Robustness Evaluation",
        "brief": "Testing robustness against corruption and noise."
      }
    ]
  },
  {
    "id": "self-supervised-vision",
    "name": "Self-Supervised Learning for Vision",
    "brief": "Learn visual features without human annotation labels.",
    "category": "Deep Learning",
    "difficulty": "Hard",
    "prerequisites": [
      "Introduction to CNNs",
      "Data Augmentation & Training Tricks"
    ],
    "subtopics": [
      {
        "id": "cv-ssl-contrastive",
        "name": "Contrastive Learning (SimCLR, MoCo)",
        "brief": "Aligning positive views and pushing negative views."
      },
      {
        "id": "cv-mae",
        "name": "Masked Autoencoders (MAE)",
        "brief": "Reconstructing hidden patches of images."
      },
      {
        "id": "cv-dino-ssl",
        "name": "DINO & Self-Distillation",
        "brief": "Training ViT architectures without labels."
      }
    ]
  },
  {
    "id": "explainability-interpretability",
    "name": "Explainability & Interpretability",
    "brief": "Understand model decisions using attribution maps.",
    "category": "Deep Learning",
    "difficulty": "Medium-Hard",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-gradcam",
        "name": "Grad-CAM & Saliency Maps",
        "brief": "Using final conv layer gradients to map focus areas."
      },
      {
        "id": "cv-shap",
        "name": "SHAP for Image Models",
        "brief": "Calculating game-theoretic pixel contributions."
      },
      {
        "id": "cv-feature-vis",
        "name": "What Does the Network Actually See?",
        "brief": "Synthesizing inputs that maximize activations."
      }
    ]
  },
  {
    "id": "end-to-end-projects",
    "name": "End-to-End Projects",
    "brief": "Build functional production computer vision projects.",
    "category": "Projects",
    "difficulty": "Mixed",
    "prerequisites": [
      "Deep Learning & Classical CV basics"
    ],
    "subtopics": [
      {
        "id": "cv-proj-alpr",
        "name": "Build a Real-Time License Plate Reader [Medium]",
        "brief": "YOLO detection + OCR recognition pipeline."
      },
      {
        "id": "cv-proj-search",
        "name": "Build a Visual Search Engine [Hard]",
        "brief": "Feature database retrieval using vector embeddings."
      },
      {
        "id": "cv-proj-defect",
        "name": "Build a Defect Detection System (Manufacturing) [Hard]",
        "brief": "Anomaly segmentation under strict timing limits."
      },
      {
        "id": "cv-proj-filter",
        "name": "Build an AR Filter (Face Mesh + Overlay) [Medium]",
        "brief": "MediaPipe keypoint tracking + image mapping."
      },
      {
        "id": "cv-proj-scanner",
        "name": "Build a Document Scanner App [Easy-Medium]",
        "brief": "Contour perspective transformation + binarization."
      }
    ]
  },
  {
    "id": "cv-core-math",
    "name": "Math for computer vision",
    "category": "Fundamentals",
    "brief": "Implement matrix-based 2D transformations and cosine similarity.",
    "difficulty": "Easy-Medium",
    "prerequisites": [
      "Image Basics & Representation"
    ],
    "subtopics": [
      {
        "id": "cv-core-math-1",
        "name": "Vectors and matrices",
        "brief": "Learn Vectors and matrices from first principles, with a small implementation."
      },
      {
        "id": "cv-core-math-2",
        "name": "dot products and norms",
        "brief": "Learn dot products and norms from first principles, with a small implementation."
      },
      {
        "id": "cv-core-math-3",
        "name": "linear transforms",
        "brief": "Learn linear transforms from first principles, with a small implementation."
      },
      {
        "id": "cv-core-math-4",
        "name": "probability and gradients",
        "brief": "Learn probability and gradients from first principles, with a small implementation."
      },
      {
        "id": "cv-core-math-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Implement matrix-based 2D transformations and cosine similarity. Interview: Explain why gradients matter in neural network training."
      }
    ]
  },
  {
    "id": "cv-core-pytorch",
    "name": "PyTorch from scratch",
    "category": "Deep Learning",
    "brief": "Train a small classifier and plot learning curves.",
    "difficulty": "Easy-Medium",
    "prerequisites": [
      "Image Basics & Representation",
      "Basic Python"
    ],
    "subtopics": [
      {
        "id": "cv-core-pytorch-1",
        "name": "Tensors and autograd",
        "brief": "Learn Tensors and autograd from first principles, with a small implementation."
      },
      {
        "id": "cv-core-pytorch-2",
        "name": "datasets and dataloaders",
        "brief": "Learn datasets and dataloaders from first principles, with a small implementation."
      },
      {
        "id": "cv-core-pytorch-3",
        "name": "training loops",
        "brief": "Learn training loops from first principles, with a small implementation."
      },
      {
        "id": "cv-core-pytorch-4",
        "name": "checkpoints",
        "brief": "Learn checkpoints from first principles, with a small implementation."
      },
      {
        "id": "cv-core-pytorch-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Train a small classifier and plot learning curves. Interview: What happens during backward propagation?"
      }
    ]
  },
  {
    "id": "cv-core-attention",
    "name": "Transformers from scratch",
    "category": "Transformers & Attention",
    "brief": "Implement scaled dot-product attention and a tiny transformer.",
    "difficulty": "Easy-Medium",
    "prerequisites": [
      "Introduction to CNNs"
    ],
    "subtopics": [
      {
        "id": "cv-core-attention-1",
        "name": "Tokens and embeddings",
        "brief": "Learn Tokens and embeddings from first principles, with a small implementation."
      },
      {
        "id": "cv-core-attention-2",
        "name": "Q K V",
        "brief": "Learn Q K V from first principles, with a small implementation."
      },
      {
        "id": "cv-core-attention-3",
        "name": "self and cross attention",
        "brief": "Learn self and cross attention from first principles, with a small implementation."
      },
      {
        "id": "cv-core-attention-4",
        "name": "positional encodings",
        "brief": "Learn positional encodings from first principles, with a small implementation."
      },
      {
        "id": "cv-core-attention-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Implement scaled dot-product attention and a tiny transformer. Interview: Why does attention complexity grow with token count?"
      }
    ]
  },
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
  },
  {
    "id": "cv-advanced-image-reconstruction",
    "name": "Reconstruction to pixels",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Train a small autoencoder to reconstruct images; inspect latents. Interview focus: Why do many generative systems use latents?",
    "difficulty": "Medium",
    "prerequisites": [
      "Image Basics & Representation",
      "Introduction to CNNs",
      "Vision Transformers (ViT)"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-image-reconstruction-1",
        "name": "Autoencoders",
        "brief": "Study Autoencoders with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results.",
        "sourceUrl": "https://arxiv.org/abs/1312.6114"
      },
      {
        "id": "cv-advanced-image-reconstruction-2",
        "name": "bottlenecks",
        "brief": "Study bottlenecks with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-image-reconstruction-3",
        "name": "reconstruction loss",
        "brief": "Study reconstruction loss with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-image-reconstruction-4",
        "name": "VAEs",
        "brief": "Study VAEs with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-image-reconstruction-5",
        "name": "latent representations",
        "brief": "Study latent representations with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-image-reconstruction-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Train a small autoencoder to reconstruct images; inspect latents. Interview: Why do many generative systems use latents?"
      }
    ]
  },
  {
    "id": "cv-advanced-diffusion",
    "name": "Diffusion and flow matching",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Implement a tiny diffusion model on small images. Interview focus: Explain how prediction of noise produces an image.",
    "difficulty": "Hard",
    "prerequisites": [
      "Reconstruction to pixels"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-diffusion-1",
        "name": "Forward noise",
        "brief": "Study Forward noise with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-diffusion-2",
        "name": "denoising",
        "brief": "Study denoising with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-diffusion-3",
        "name": "noise schedules",
        "brief": "Study noise schedules with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-diffusion-4",
        "name": "sampling",
        "brief": "Study sampling with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-diffusion-5",
        "name": "flow matching intuition",
        "brief": "Study flow matching intuition with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-diffusion-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Implement a tiny diffusion model on small images. Interview: Explain how prediction of noise produces an image."
      }
    ]
  },
  {
    "id": "cv-advanced-dit",
    "name": "Image generation with transformers",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Trace a DiT forward pass and train a toy conditional model. Interview focus: How does a DiT differ from a ViT or language model?",
    "difficulty": "Hard",
    "prerequisites": [
      "Diffusion and flow matching"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-dit-1",
        "name": "Latent patches",
        "brief": "Study Latent patches with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results.",
        "sourceUrl": "https://arxiv.org/abs/2212.09748"
      },
      {
        "id": "cv-advanced-dit-2",
        "name": "diffusion transformers",
        "brief": "Study diffusion transformers with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-dit-3",
        "name": "timestep conditioning",
        "brief": "Study timestep conditioning with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-dit-4",
        "name": "cross-attention",
        "brief": "Study cross-attention with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-dit-5",
        "name": "classifier-free guidance",
        "brief": "Study classifier-free guidance with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-dit-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Trace a DiT forward pass and train a toy conditional model. Interview: How does a DiT differ from a ViT or language model?"
      }
    ]
  },
  {
    "id": "cv-advanced-pixel-decode",
    "name": "Pixel and latent decoders",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Compare reconstructed images and a pretrained text-to-image pipeline. Interview focus: What are the tradeoffs of token, pixel and latent generation?",
    "difficulty": "Hard",
    "prerequisites": [
      "Image generation with transformers"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-pixel-decode-1",
        "name": "VAE decoding",
        "brief": "Study VAE decoding with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-pixel-decode-2",
        "name": "pixel-space diffusion",
        "brief": "Study pixel-space diffusion with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-pixel-decode-3",
        "name": "autoregressive image tokens",
        "brief": "Study autoregressive image tokens with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-pixel-decode-4",
        "name": "convolutional decoders",
        "brief": "Study convolutional decoders with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-pixel-decode-5",
        "name": "quality metrics",
        "brief": "Study quality metrics with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-pixel-decode-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Compare reconstructed images and a pretrained text-to-image pipeline. Interview: What are the tradeoffs of token, pixel and latent generation?"
      }
    ]
  },
  {
    "id": "cv-advanced-video",
    "name": "Video representation",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Extract and align frames; estimate frame-to-frame differences. Interview focus: What is temporal consistency?",
    "difficulty": "Medium",
    "prerequisites": [
      "Pixel and latent decoders"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-video-1",
        "name": "Frame sequences",
        "brief": "Study Frame sequences with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-video-2",
        "name": "temporal sampling",
        "brief": "Study temporal sampling with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-video-3",
        "name": "spatiotemporal features",
        "brief": "Study spatiotemporal features with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-video-4",
        "name": "occlusion",
        "brief": "Study occlusion with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-video-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Extract and align frames; estimate frame-to-frame differences. Interview: What is temporal consistency?"
      }
    ]
  },
  {
    "id": "cv-advanced-flow",
    "name": "Optical flow and tracking",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Compute sparse and dense flow and visualize point tracks. Interview focus: Distinguish optical flow from object tracking.",
    "difficulty": "Hard",
    "prerequisites": [
      "Video representation"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-flow-1",
        "name": "Lucas-Kanade",
        "brief": "Study Lucas-Kanade with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-flow-2",
        "name": "dense optical flow",
        "brief": "Study dense optical flow with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-flow-3",
        "name": "RAFT",
        "brief": "Study RAFT with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-flow-4",
        "name": "tracking metrics",
        "brief": "Study tracking metrics with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-flow-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Compute sparse and dense flow and visualize point tracks. Interview: Distinguish optical flow from object tracking."
      }
    ]
  },
  {
    "id": "motion-aware-point-tracking",
    "name": "Motion-Aware Sparse Point Tracking (CoWTracker2)",
    "brief": "Study sparse point tracking by feature warping, visibility and confidence prediction, and 3D motion-state estimation. Connect point trajectories to dynamic-scene understanding, camera-motion separation, and downstream 3D reconstruction.",
    "category": "Advanced Computer Vision & Spatial AI",
    "difficulty": "Hard",
    "prerequisites": [
      "Optical Flow & Motion Estimation",
      "Video Understanding",
      "Vision Transformers (ViT)"
    ],
    "subtopics": [
      {
        "id": "cv-point-tracking-foundations",
        "name": "Point Tracking Foundations: TAP, CoTracker and Sparse vs Dense Tracking",
        "brief": "Understand query-point trajectories across video frames, long-range correspondence, visibility, occlusion, and the differences between sparse keypoint tracking and dense point tracking."
      },
      {
        "id": "cv-cowtracker-warping",
        "name": "CoWTracker: Feature Warping vs Correlation Volumes",
        "brief": "Study iterative feature warping, feature sampling, spatio-temporal refinement, and why warping can avoid the memory and compute cost of explicit correlation or cost volumes. Reference: https://cowtracker.github.io/"
      },
      {
        "id": "cv-cowtracker2-architecture",
        "name": "CoWTracker2 Architecture: Sparse Warping and Support Points",
        "brief": "Trace the query-point pipeline: sample frame features at the current point estimate, compare them with query-frame features, refine tracks iteratively with a point-time transformer, and co-track nearby support points to restore local context. Paper: https://arxiv.org/abs/2612.37752"
      },
      {
        "id": "cv-cowtracker2-motion-state",
        "name": "3D Motion-State Prediction: Camera Motion vs Physical Motion",
        "brief": "Understand how preserved raw image features support a per-point motion-state prediction that distinguishes apparent image motion caused by camera movement from actual movement in the 3D world. This is a motion-state flag, not a complete metric 3D trajectory."
      },
      {
        "id": "cv-cowtracker2-outputs-evaluation",
        "name": "Track Outputs, Visibility, Confidence and Evaluation",
        "brief": "Inspect sub-pixel 2D tracks, per-frame visibility, confidence and moving-state outputs. Reproduce evaluation on TAP-Vid and RoboTAP; study occlusion, query-frame choice, temporal consistency and failure cases. Official code: https://github.com/facebookresearch/cowtracker2"
      },
      {
        "id": "cv-cowtracker2-3d-lifting",
        "name": "Lifting 2D Tracks to 3D and Dynamic-Scene Camera Pose",
        "brief": "Combine 2D point tracks with depth or a 3D reconstruction model to obtain 3D point trajectories; investigate static-point selection for bundle adjustment and camera-pose recovery in dynamic scenes."
      },
      {
        "id": "cv-cowtracker2-agrivision",
        "name": "AgriVision Implementation: Plant and Leaf Motion Tracking",
        "brief": "Build a video experiment that tracks selected points on leaves, stems or crop machinery. Compare fixed-camera and moving-camera recordings, separate camera-induced motion from physical plant motion, inspect visibility/confidence, and document limitations caused by wind, occlusion, lighting and growth across sessions."
      },
      {
        "id": "cv-cowtracker2-reproduction",
        "name": "Reproduce the Model and Understand Deployment Constraints",
        "brief": "Set up the official PyTorch implementation, run the supplied demo, profile frame count and GPU memory, and record reproducibility steps. The published model requires CUDA and reports about 20 GB GPU memory for a 100-frame video. The repository uses the FAIR Noncommercial Research License; review it before any commercial use. Demo: https://huggingface.co/spaces/facebook/cowtracker2"
      }
    ]
  },
  {
    "id": "cv-advanced-3d-math",
    "name": "3D geometry and camera pose",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Reconstruct a point cloud from an RGB-D frame. Interview focus: Explain coordinate transforms between world and camera frames.",
    "difficulty": "Medium",
    "prerequisites": [
      "Motion-Aware Sparse Point Tracking (CoWTracker2)"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-3d-math-1",
        "name": "Coordinate frames",
        "brief": "Study Coordinate frames with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-3d-math-2",
        "name": "intrinsics and extrinsics",
        "brief": "Study intrinsics and extrinsics with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-3d-math-3",
        "name": "rotations and quaternions",
        "brief": "Study rotations and quaternions with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-3d-math-4",
        "name": "projection and backprojection",
        "brief": "Study projection and backprojection with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-3d-math-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Reconstruct a point cloud from an RGB-D frame. Interview: Explain coordinate transforms between world and camera frames."
      }
    ]
  },
  {
    "id": "cv-advanced-reconstruction",
    "name": "Multi-view reconstruction",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Reconstruct a small scene from photos using a mature tool and inspect errors. Interview focus: What assumptions enable triangulation?",
    "difficulty": "Hard",
    "prerequisites": [
      "3D geometry and camera pose"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-reconstruction-1",
        "name": "Epipolar geometry",
        "brief": "Study Epipolar geometry with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-reconstruction-2",
        "name": "triangulation",
        "brief": "Study triangulation with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-reconstruction-3",
        "name": "SfM and bundle adjustment",
        "brief": "Study SfM and bundle adjustment with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-reconstruction-4",
        "name": "MVS",
        "brief": "Study MVS with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-reconstruction-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Reconstruct a small scene from photos using a mature tool and inspect errors. Interview: What assumptions enable triangulation?"
      }
    ]
  },
  {
    "id": "cv-advanced-depth",
    "name": "Depth and geometry foundation models",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Compare depth and pose outputs; visualize a reconstructed scene. Interview focus: Why is monocular depth often scale ambiguous?",
    "difficulty": "Hard",
    "prerequisites": [
      "Multi-view reconstruction"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-depth-1",
        "name": "Stereo and monocular depth",
        "brief": "Study Stereo and monocular depth with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results.",
        "sourceUrl": "https://github.com/facebookresearch/vggt"
      },
      {
        "id": "cv-advanced-depth-2",
        "name": "Depth Anything",
        "brief": "Study Depth Anything with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-depth-3",
        "name": "DUSt3R/MASt3R",
        "brief": "Study DUSt3R/MASt3R with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-depth-4",
        "name": "VGGT",
        "brief": "Study VGGT with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-depth-5",
        "name": "scale ambiguity",
        "brief": "Study scale ambiguity with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-depth-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Compare depth and pose outputs; visualize a reconstructed scene. Interview: Why is monocular depth often scale ambiguous?"
      }
    ]
  },
  {
    "id": "cv-advanced-slam",
    "name": "SLAM and spatial perception",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Run an RGB-D or visual SLAM demo and plot trajectory error. Interview focus: What is drift and how does loop closure reduce it?",
    "difficulty": "Hard",
    "prerequisites": [
      "Depth and geometry foundation models"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-slam-1",
        "name": "Visual odometry",
        "brief": "Study Visual odometry with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-slam-2",
        "name": "feature association",
        "brief": "Study feature association with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-slam-3",
        "name": "loop closure",
        "brief": "Study loop closure with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-slam-4",
        "name": "pose graphs",
        "brief": "Study pose graphs with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-slam-5",
        "name": "mapping",
        "brief": "Study mapping with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-slam-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Run an RGB-D or visual SLAM demo and plot trajectory error. Interview: What is drift and how does loop closure reduce it?"
      }
    ]
  },
  {
    "id": "cv-advanced-scene-flow",
    "name": "RGB-D and 3D motion",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Estimate and visualize 3D motion on a suitable RGB-D or simulated sequence. Interview focus: How do you distinguish camera motion from object motion?",
    "difficulty": "Hard",
    "prerequisites": [
      "SLAM and spatial perception"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-scene-flow-1",
        "name": "Scene flow",
        "brief": "Study Scene flow with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results.",
        "sourceUrl": "https://github.com/nvidia-isaac/FoundationFlow"
      },
      {
        "id": "cv-advanced-scene-flow-2",
        "name": "depth backprojection",
        "brief": "Study depth backprojection with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-scene-flow-3",
        "name": "camera ego-motion",
        "brief": "Study camera ego-motion with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-scene-flow-4",
        "name": "FoundationFlow",
        "brief": "Study FoundationFlow with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-scene-flow-5",
        "name": "sim-to-real",
        "brief": "Study sim-to-real with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-scene-flow-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Estimate and visualize 3D motion on a suitable RGB-D or simulated sequence. Interview: How do you distinguish camera motion from object motion?"
      },
      {
        "id": "cv-advanced-scene-flow-linkedin",
        "name": "Original LinkedIn research resource",
        "brief": "Read the original post and cross-check claims against the paper or official repository.",
        "sourceUrl": "https://lnkd.in/p/d_gSK74V"
      }
    ]
  },
  {
    "id": "cv-advanced-graphics",
    "name": "Rendering foundations",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Render a simple scene and export RGB, depth and segmentation passes. Interview focus: Rasterization versus ray tracing: when would you use each?",
    "difficulty": "Medium",
    "prerequisites": [
      "RGB-D and 3D motion"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-graphics-1",
        "name": "Meshes",
        "brief": "Study Meshes with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-graphics-2",
        "name": "rasterization",
        "brief": "Study rasterization with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-graphics-3",
        "name": "z-buffer",
        "brief": "Study z-buffer with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-graphics-4",
        "name": "materials and lighting",
        "brief": "Study materials and lighting with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-graphics-5",
        "name": "ray tracing concepts",
        "brief": "Study ray tracing concepts with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-graphics-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Render a simple scene and export RGB, depth and segmentation passes. Interview: Rasterization versus ray tracing: when would you use each?"
      }
    ]
  },
  {
    "id": "cv-advanced-nerf",
    "name": "Novel view synthesis",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Reconstruct a small static scene and compare held-out views. Interview focus: How do NeRF and Gaussian splatting represent a scene?",
    "difficulty": "Hard",
    "prerequisites": [
      "Rendering foundations"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-nerf-1",
        "name": "NeRF",
        "brief": "Study NeRF with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-nerf-2",
        "name": "radiance fields",
        "brief": "Study radiance fields with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-nerf-3",
        "name": "differentiable rendering",
        "brief": "Study differentiable rendering with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-nerf-4",
        "name": "3D Gaussian Splatting",
        "brief": "Study 3D Gaussian Splatting with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-nerf-5",
        "name": "PSNR/SSIM/LPIPS",
        "brief": "Study PSNR/SSIM/LPIPS with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-nerf-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Reconstruct a small static scene and compare held-out views. Interview: How do NeRF and Gaussian splatting represent a scene?"
      }
    ]
  },
  {
    "id": "cv-advanced-video-gen",
    "name": "Video generation",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Use a lightweight video generation experiment and inspect flicker. Interview focus: Why is video generation harder than independent image generation?",
    "difficulty": "Hard",
    "prerequisites": [
      "Novel view synthesis"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-video-gen-1",
        "name": "Temporal attention",
        "brief": "Study Temporal attention with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-video-gen-2",
        "name": "video diffusion",
        "brief": "Study video diffusion with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-video-gen-3",
        "name": "Wan architecture",
        "brief": "Study Wan architecture with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-video-gen-4",
        "name": "conditioning with depth and pose",
        "brief": "Study conditioning with depth and pose with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-video-gen-5",
        "name": "consistency",
        "brief": "Study consistency with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-video-gen-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Use a lightweight video generation experiment and inspect flicker. Interview: Why is video generation harder than independent image generation?"
      }
    ]
  },
  {
    "id": "cv-advanced-pixrenderer",
    "name": "PixRenderer research lab",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Prototype structural frame inputs and compare available baseline inference before attempting full research model. Interview focus: How can a renderer decode pixels without an inference-time VAE?",
    "difficulty": "Hard",
    "prerequisites": [
      "Video generation"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-pixrenderer-1",
        "name": "Geometry-conditioned generation",
        "brief": "Study Geometry-conditioned generation with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results.",
        "sourceUrl": "https://arxiv.org/abs/2612.41443"
      },
      {
        "id": "cv-advanced-pixrenderer-2",
        "name": "structure encoder",
        "brief": "Study structure encoder with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-pixrenderer-3",
        "name": "VAE-free inference",
        "brief": "Study VAE-free inference with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-pixrenderer-4",
        "name": "feature-coupled streaming decoder",
        "brief": "Study feature-coupled streaming decoder with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-pixrenderer-5",
        "name": "distillation and cache",
        "brief": "Study distillation and cache with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-pixrenderer-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Prototype structural frame inputs and compare available baseline inference before attempting full research model. Interview: How can a renderer decode pixels without an inference-time VAE?"
      },
      {
        "id": "cv-advanced-pixrenderer-linkedin",
        "name": "Original LinkedIn research resource",
        "brief": "Read the original post and cross-check claims against the paper or official repository.",
        "sourceUrl": "https://lnkd.in/p/d-9MJcty"
      }
    ]
  },
  {
    "id": "cv-advanced-world-models",
    "name": "World model fundamentals",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Train or run a toy action-conditioned dynamics predictor. Interview focus: How does a world model differ from a video generator?",
    "difficulty": "Hard",
    "prerequisites": [
      "PixRenderer research lab"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-world-models-1",
        "name": "State and observation",
        "brief": "Study State and observation with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-world-models-2",
        "name": "dynamics",
        "brief": "Study dynamics with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-world-models-3",
        "name": "actions and controls",
        "brief": "Study actions and controls with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-world-models-4",
        "name": "prediction horizons",
        "brief": "Study prediction horizons with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-world-models-5",
        "name": "causal video",
        "brief": "Study causal video with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-world-models-6",
        "name": "evaluation",
        "brief": "Study evaluation with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-world-models-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Train or run a toy action-conditioned dynamics predictor. Interview: How does a world model differ from a video generator?"
      }
    ]
  },
  {
    "id": "cv-advanced-usd",
    "name": "OpenUSD and digital twins",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Build an authored 3D scene and export or inspect it as USD. Interview focus: Why is composition important in complex 3D scenes?",
    "difficulty": "Hard",
    "prerequisites": [
      "World model fundamentals"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-usd-1",
        "name": "Stages/prim hierarchy",
        "brief": "Study Stages/prim hierarchy with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results.",
        "sourceUrl": "https://docs.nvidia.com/learn-openusd/latest/index.html"
      },
      {
        "id": "cv-advanced-usd-2",
        "name": "transforms",
        "brief": "Study transforms with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-usd-3",
        "name": "layers and composition",
        "brief": "Study layers and composition with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-usd-4",
        "name": "materials",
        "brief": "Study materials with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-usd-5",
        "name": "cameras",
        "brief": "Study cameras with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-usd-6",
        "name": "USD export",
        "brief": "Study USD export with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-usd-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Build an authored 3D scene and export or inspect it as USD. Interview: Why is composition important in complex 3D scenes?"
      }
    ]
  },
  {
    "id": "cv-advanced-omniverse",
    "name": "NVIDIA Omniverse and Isaac Sim",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Generate RGB/depth/labels and train or evaluate a perception model. Interview focus: How would you test sim-to-real transfer?",
    "difficulty": "Hard",
    "prerequisites": [
      "OpenUSD and digital twins"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-omniverse-1",
        "name": "USD scene assembly",
        "brief": "Study USD scene assembly with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results.",
        "sourceUrl": "https://developer.nvidia.com/isaac/sim"
      },
      {
        "id": "cv-advanced-omniverse-2",
        "name": "camera sensors",
        "brief": "Study camera sensors with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-omniverse-3",
        "name": "synthetic labels",
        "brief": "Study synthetic labels with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-omniverse-4",
        "name": "domain randomization",
        "brief": "Study domain randomization with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-omniverse-5",
        "name": "physics simulation",
        "brief": "Study physics simulation with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-omniverse-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Generate RGB/depth/labels and train or evaluate a perception model. Interview: How would you test sim-to-real transfer?"
      }
    ]
  },
  {
    "id": "cv-advanced-worldforge",
    "name": "WorldForge system integration",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Build an interactive scene with separate geometry, perception and rendering services; compare latency and visual consistency. Interview focus: Design a responsive AI renderer with fallback when the model is slow.",
    "difficulty": "Hard",
    "prerequisites": [
      "NVIDIA Omniverse and Isaac Sim"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-worldforge-1",
        "name": "Scene state",
        "brief": "Study Scene state with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-worldforge-2",
        "name": "deterministic geometry passes",
        "brief": "Study deterministic geometry passes with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-worldforge-3",
        "name": "perception and tracking",
        "brief": "Study perception and tracking with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-worldforge-4",
        "name": "conditional rendering",
        "brief": "Study conditional rendering with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-worldforge-5",
        "name": "synchronization and latency",
        "brief": "Study synchronization and latency with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-worldforge-6",
        "name": "model limitations",
        "brief": "Study model limitations with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-worldforge-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Build an interactive scene with separate geometry, perception and rendering services; compare latency and visual consistency. Interview: Design a responsive AI renderer with fallback when the model is slow."
      }
    ]
  },
  {
    "id": "cv-advanced-spatial",
    "name": "Spatial computing fundamentals",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Map scene coordinates to a simple spatial viewer using recorded or simulated data. Interview focus: Explain world tracking and coordinate alignment.",
    "difficulty": "Medium",
    "prerequisites": [
      "WorldForge system integration"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-spatial-1",
        "name": "6DoF",
        "brief": "Study 6DoF with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-spatial-2",
        "name": "world anchors",
        "brief": "Study world anchors with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-spatial-3",
        "name": "plane and scene reconstruction",
        "brief": "Study plane and scene reconstruction with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-spatial-4",
        "name": "point clouds and meshes",
        "brief": "Study point clouds and meshes with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-spatial-5",
        "name": "interaction geometry",
        "brief": "Study interaction geometry with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-spatial-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Map scene coordinates to a simple spatial viewer using recorded or simulated data. Interview: Explain world tracking and coordinate alignment."
      }
    ]
  },
  {
    "id": "cv-advanced-apple-vision",
    "name": "Apple computer vision stack",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Export a small model to Core ML and test supported inference; prototype USDZ viewing as appropriate. Interview focus: How would you design private, on-device vision inference?",
    "difficulty": "Hard",
    "prerequisites": [
      "Spatial computing fundamentals"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-apple-vision-1",
        "name": "Vision framework concepts",
        "brief": "Study Vision framework concepts with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results.",
        "sourceUrl": "https://developer.apple.com/documentation/arkit/arkit-in-visionos"
      },
      {
        "id": "cv-advanced-apple-vision-2",
        "name": "ARKit world and scene data",
        "brief": "Study ARKit world and scene data with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-apple-vision-3",
        "name": "Core ML",
        "brief": "Study Core ML with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-apple-vision-4",
        "name": "RealityKit as a viewer",
        "brief": "Study RealityKit as a viewer with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-apple-vision-5",
        "name": "privacy and data availability",
        "brief": "Study privacy and data availability with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-apple-vision-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Export a small model to Core ML and test supported inference; prototype USDZ viewing as appropriate. Interview: How would you design private, on-device vision inference?"
      }
    ]
  },
  {
    "id": "cv-advanced-edge",
    "name": "Edge model optimization",
    "category": "Advanced Computer Vision & Spatial AI",
    "brief": "Benchmark a small model on supported local hardware. Interview focus: What tradeoffs matter for mobile CV latency?",
    "difficulty": "Hard",
    "prerequisites": [
      "Apple computer vision stack"
    ],
    "subtopics": [
      {
        "id": "cv-advanced-edge-1",
        "name": "Quantization",
        "brief": "Study Quantization with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-edge-2",
        "name": "pruning concepts",
        "brief": "Study pruning concepts with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-edge-3",
        "name": "model conversion",
        "brief": "Study model conversion with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-edge-4",
        "name": "CPU/GPU/Neural Engine tradeoffs",
        "brief": "Study CPU/GPU/Neural Engine tradeoffs with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-edge-5",
        "name": "battery/thermal/latency benchmarks",
        "brief": "Study battery/thermal/latency benchmarks with a visual example, mathematical intuition and a minimal runnable experiment. Explain assumptions, limitations and how to validate results."
      },
      {
        "id": "cv-advanced-edge-lab",
        "name": "Hands-on lab and interview practice",
        "brief": "Benchmark a small model on supported local hardware. Interview: What tradeoffs matter for mobile CV latency?"
      }
    ]
  }
];
