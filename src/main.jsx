
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import cytoscape from 'cytoscape';

import {
    Network,
    BookOpen,
    Compass,
    ChevronDown,
    ChevronRight,
    PanelLeftClose,
    PanelLeftOpen,
    PanelRightClose,
    PanelRightOpen,
    SlidersHorizontal,
    ArrowUpRight,
    Star,
    GitBranch,
    Layers,
    Lightbulb,
    Filter,
    X,
    Settings,
    Sun,
    Moon,
    Search,
    FolderKanban,
    LogOut,
    UserRound
} from 'lucide-react';

import { branches, nodes, edges, specialPaths } from './data';
// Load supabase.js only if it exists, so a missing file or package
// can never break the build. Without it, the app runs in guest mode.
const supabaseModule = Object.values(
    import.meta.glob('./supabase.js', { eager: true })
)[0] || {};
const supabase = supabaseModule.supabase || null;
const authConfigured = Boolean(supabaseModule.authConfigured && supabase);
import './style.css';

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 20;
const ZOOM_STEP = 1.6;

// ========================================
// SETTINGS
// ========================================

const SETTINGS_KEY = 'skilltree-settings';

// Same colours as the original settings panel.
const ACCENTS = {
    mint: { name: 'Mint', color: '#74e1c8', soft: '#a4e9db' },
    purple: { name: 'Purple', color: '#9c79ff', soft: '#cbb8ff' },
    blue: { name: 'Blue', color: '#65a9ff', soft: '#b3d4ff' },
    orange: { name: 'Orange', color: '#f6bd60', soft: '#fbdca8' },
    pink: { name: 'Pink', color: '#ff79b8', soft: '#ffb3d6' },
    green: { name: 'Green', color: '#8be28b', soft: '#c2f0c2' }
};

const LAYOUTS = [
    { id: 'network', name: 'Original Network', icon: Network },
    { id: 'radial', name: 'Radial', icon: Network },
    { id: 'sunburst', name: 'Sunburst', icon: Compass },
    { id: 'tree', name: 'Tree', icon: GitBranch },
    { id: 'circle', name: 'Circle', icon: Compass },
    { id: 'grid', name: 'Grid', icon: Layers }
];

const DEFAULT_SETTINGS = {
    theme: 'dark',
    ui: 'current',
    layout: 'network',
    accent: 'mint'
};

// The older version saved each setting under its own key.
// Pick those up once so nobody loses their theme after the update.
const readLegacySettings = () => {
    const legacy = {};

    try {
        const theme = localStorage.getItem('skilltree-theme');
        const ui = localStorage.getItem('skilltree-ui');
        const accentHex = localStorage.getItem('skilltree-accent');
        const layout = localStorage.getItem('skilltree-graph-form');

        if (theme) legacy.theme = theme;
        if (ui) legacy.ui = ui;
        if (layout) legacy.layout = layout;

        if (accentHex) {
            const match = Object.entries(ACCENTS).find(
                ([, accent]) => accent.color.toLowerCase() === accentHex.toLowerCase()
            );
            if (match) legacy.accent = match[0];
        }
    } catch {
        // ignore
    }

    return legacy;
};

const loadSettings = () => {
    try {
        const saved = localStorage.getItem(SETTINGS_KEY);
        const stored = saved ? JSON.parse(saved) : readLegacySettings();
        const merged = { ...DEFAULT_SETTINGS, ...stored };

        // Guard against stale or broken saved values.
        if (!['dark', 'light'].includes(merged.theme)) merged.theme = 'dark';
        if (!['current', 'classic'].includes(merged.ui)) merged.ui = 'current';
        if (!LAYOUTS.some((layout) => layout.id === merged.layout)) merged.layout = 'network';
        if (!ACCENTS[merged.accent]) merged.accent = 'mint';

        return merged;
    } catch {
        return { ...DEFAULT_SETTINGS };
    }
};

const TYPE_RANK = { root: 0, branch: 1, concept: 2, special: 3 };

const branchOrder = (id) => {
    const index = branches.findIndex((branch) => branch.id === id);
    return index === -1 ? 999 : index;
};

const sortByBranch = (a, b) =>
    branchOrder(a.data('branch')) - branchOrder(b.data('branch')) ||
    (TYPE_RANK[a.data('type')] ?? 2) - (TYPE_RANK[b.data('type')] ?? 2);

// Sunburst: each branch gets a wedge sized by how many nodes it has.
// Root sits in the middle, branch hubs on the inner ring, concepts
// fan out in rings across their wedge, specializations on the edge.
const sunburstPositions = (cy) => {
    const positions = {};
    const groups = new Map();

    cy.nodes().forEach((node) => {
        if (node.data('type') === 'root') {
            positions[node.id()] = { x: 0, y: 0 };
            return;
        }

        const key = node.data('branch') || 'other';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(node);
    });

    const ordered = [...groups.entries()].sort(
        (a, b) => branchOrder(a[0]) - branchOrder(b[0])
    );

    const total = ordered.reduce((sum, [, list]) => sum + list.length, 0) || 1;
    const GAP = 0.04;
    let angle = -Math.PI / 2;

    ordered.forEach(([, list]) => {
        const span = (list.length / total) * Math.PI * 2;
        const start = angle + GAP / 2;
        const end = angle + span - GAP / 2;
        const mid = (start + end) / 2;

        const hubs = list.filter((n) => n.data('type') === 'branch');
        const specials = list.filter((n) => n.data('type') === 'special');
        const concepts = list.filter(
            (n) => !['branch', 'special'].includes(n.data('type'))
        );

        const place = (node, radius, theta) => {
            positions[node.id()] = {
                x: Math.cos(theta) * radius,
                y: Math.sin(theta) * radius
            };
        };

        const spread = (items, radius) => {
            items.forEach((node, i) => {
                const t = items.length === 1 ? 0.5 : i / (items.length - 1);
                place(node, radius, start + (end - start) * t);
            });
        };

        hubs.forEach((node) => place(node, 170, mid));

        // Fit as many concepts per ring as the wedge allows.
        const perRing = Math.max(2, Math.floor(((end - start) * 320) / 46));
        for (let i = 0; i < concepts.length; i += perRing) {
            spread(concepts.slice(i, i + perRing), 320 + (i / perRing) * 95);
        }

        const outer = 320 + Math.ceil(concepts.length / perRing) * 95 + 40;
        spread(specials, outer);

        angle += span;
    });

    return positions;
};

const getLayoutOptions = (name, cy) => {
    const base = {
        animate: true,
        animationDuration: 700,
        fit: true,
        padding: 65
    };

    switch (name) {
        case 'radial':
            return {
                ...base,
                name: 'concentric',
                concentric: (node) => 4 - (TYPE_RANK[node.data('type')] ?? 2),
                levelWidth: () => 1,
                minNodeSpacing: 22,
                startAngle: -Math.PI / 2
            };

        case 'sunburst': {
            const positions = sunburstPositions(cy);
            return {
                ...base,
                name: 'preset',
                positions: (node) => positions[node.id()] || { x: 0, y: 0 }
            };
        }

        case 'tree':
            return {
                ...base,
                name: 'breadthfirst',
                roots: cy.getElementById('root').length ? '#root' : undefined,
                directed: false,
                spacingFactor: 1.15,
                avoidOverlap: true
            };

        case 'circle':
            return {
                ...base,
                name: 'circle',
                sort: sortByBranch,
                avoidOverlap: true
            };

        case 'grid':
            return {
                ...base,
                name: 'grid',
                sort: sortByBranch,
                avoidOverlap: true,
                avoidOverlapPadding: 18
            };

        case 'network':
        default:
            return {
                ...base,
                name: 'cose',
                animationDuration: 1000,
                nodeRepulsion: 7500,
                idealEdgeLength: 95,
                edgeElasticity: 120,
                gravity: 0.24,
                randomize: true
            };
    }
};

// Graph stylesheet. Dark theme keeps the original graph colours.
const buildGraphStyle = (theme, accentKey) => {
    const light = theme === 'light';
    const accent = ACCENTS[accentKey] || ACCENTS.mint;

    const label = light ? '#4a5668' : '#a9b8c9';
    const strong = light ? '#121a24' : '#fff';
    const branchLabel = light ? '#26313f' : '#dce8f4';
    const edge = light ? '#c9d3df' : '#23364b';
    const ring = light ? '#121a24' : '#effffb';
    const matchRing = light ? '#121a24' : '#e7fff8';
    const specialBorder = light ? '#121a24' : '#fff';

    return [
        {
            selector: 'node',
            style: {
                label: 'data(label)',
                'font-size': 9,
                'font-family': 'DM Sans, sans-serif',
                color: label,
                'text-wrap': 'wrap',
                'text-max-width': 84,
                'text-valign': 'bottom',
                'text-margin-y': 6,
                'background-color': 'data(color)',
                width: 13,
                height: 13,
                'border-width': 0,
                opacity: 0.9
            }
        },
        {
            selector: 'node[type="root"]',
            style: {
                shape: 'round-rectangle',
                width: 34,
                height: 34,
                'font-size': 12,
                'font-weight': 700,
                color: strong,
                'background-color': accent.color,
                'text-max-width': 100,
                'text-margin-y': 9,
                'border-width': 2,
                'border-color': accent.soft
            }
        },
        {
            selector: 'node[type="branch"]',
            style: {
                shape: 'hexagon',
                width: 22,
                height: 22,
                'font-size': 10,
                'font-weight': 600,
                color: branchLabel,
                'text-margin-y': 8
            }
        },
        {
            selector: 'node[type="special"]',
            style: {
                shape: 'diamond',
                width: 20,
                height: 20,
                'border-width': 1.5,
                'border-color': specialBorder,
                'font-size': 10,
                'font-weight': 700
            }
        },
        {
            selector: 'node:selected',
            style: {
                'border-width': 3,
                'border-color': ring,
                width: 25,
                height: 25,
                color: strong,
                'font-size': 11,
                'font-weight': 700
            }
        },
        {
            selector: 'edge',
            style: {
                width: 1,
                'line-color': edge,
                opacity: 0.8,
                'curve-style': 'bezier'
            }
        },
        {
            selector: '.dim',
            style: {
                opacity: 0.11
            }
        },
        {
            selector: '.filtered-out',
            style: {
                display: 'none'
            }
        },
        {
            selector: '.match',
            style: {
                opacity: 1,
                'border-width': 2,
                'border-color': matchRing,
                width: 24,
                height: 24
            }
        },
        {
            selector: '.path-node',
            style: {
                opacity: 1,
                'border-width': 2,
                'border-color': '#f4e1a0',
                width: 24,
                height: 24
            }
        },
        {
            selector: '.path-edge',
            style: {
                'line-color': '#e4c76d',
                width: 2.5,
                opacity: 1
            }
        }
    ];
};

const getIsMobile = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 690px)').matches;

const nodeColor = (id) =>
    branches.find((branch) => branch.id === id)?.color || '#63d7bd';

const getBranch = (id) =>
    branches.find((branch) => branch.id === id);

const getNode = (id) =>
    nodes.find((node) => node.id === id);

// ========================================
// PATHWAY ROADMAPS
// One hand-written roadmap per pathway, keyed by the pathway title in data.js.
// Every concept id here comes from that pathway's own `ids` list.
// A pathway without an entry still gets an automatic roadmap (see buildRoadmap).
// ========================================

const ROADMAPS = {
    'Computational Neuroscience': {
        stages: [
            {
                title: 'Math foundations',
                goal: 'Get comfortable with the math every brain model is written in.',
                ids: ['math', 'calculus', 'linear', 'prob'],
                milestone: 'Simulate a leaky neuron charging and discharging using a differential equation you solve step by step.'
            },
            {
                title: 'Programming for science',
                goal: 'Turn equations into code you can run, plot and tweak.',
                ids: ['programming', 'python'],
                milestone: 'Write a Python script that loads spike-time data and plots a firing-rate histogram.'
            },
            {
                title: 'How the brain works',
                goal: 'Learn what neurons, circuits and cognition actually do.',
                ids: ['neuro', 'cogneuro'],
                milestone: 'Write a one-page explainer on how a single neuron decides to fire.'
            },
            {
                title: 'Models and learning',
                goal: 'Connect biological neurons to the artificial ones in machine learning.',
                ids: ['ml', 'neural', 'computational'],
                milestone: 'Train a tiny neural network and compare its "neurons" to the biological model from stage 1.'
            }
        ],
        capstone: {
            title: 'Spiking neuron network simulator',
            pitch: 'Build a small network of leaky integrate-and-fire neurons, feed it inputs, and show how patterns of activity emerge.',
            build: [
                'Simulate 50–200 connected neurons in Python with adjustable weights.',
                'Visualise activity as a raster plot that updates over time.',
                'Add a simple learning rule (e.g. Hebbian) and show the network adapting.'
            ],
            stretch: 'Compare your network to a standard artificial neural net on the same toy task and explain the differences.'
        }
    },

    'AI & Medical Imaging': {
        stages: [
            {
                title: 'Math for images',
                goal: 'Images are matrices; learn the math that moves and measures them.',
                ids: ['math', 'linear', 'prob'],
                milestone: 'Rotate, blur and sharpen an image using only matrix operations.'
            },
            {
                title: 'Code and data',
                goal: 'Load, clean and explore real datasets.',
                ids: ['python', 'data'],
                milestone: 'Explore a public X-ray dataset: class balance, image sizes, sample grid.'
            },
            {
                title: 'Learning from pixels',
                goal: 'Go from classic ML to deep networks that read images.',
                ids: ['ml', 'dl'],
                milestone: 'Train a small CNN to classify handwritten digits, then explain its mistakes.'
            },
            {
                title: 'Medical specialisation',
                goal: 'Apply it to scans, where accuracy and fairness really matter.',
                ids: ['imaging'],
                milestone: 'Read one published medical-imaging AI paper and summarise its dataset, model and limitations.'
            }
        ],
        capstone: {
            title: 'Pneumonia detector with explainability',
            pitch: 'Train a model on a public chest X-ray dataset and show which parts of each scan drove its decision.',
            build: [
                'Fine-tune a pretrained CNN on a public chest X-ray dataset.',
                'Report accuracy, sensitivity and specificity, not just accuracy.',
                'Overlay heatmaps (e.g. Grad-CAM) showing where the model looked.'
            ],
            stretch: 'Test the model on images from a second hospital dataset and document how performance drops.'
        }
    },

    'Robotics & Autonomous Systems': {
        stages: [
            {
                title: 'Electronics basics',
                goal: 'Understand the circuits and logic a robot runs on.',
                ids: ['circuits', 'digital'],
                milestone: 'Build (or simulate) a circuit that drives an LED and reads a button safely.'
            },
            {
                title: 'Code on hardware',
                goal: 'Write programs that run on tiny computers and talk to sensors.',
                ids: ['programming', 'microcontrollers', 'firmware'],
                milestone: 'Read a distance sensor on a microcontroller and print readings over serial.'
            },
            {
                title: 'Systems and control',
                goal: 'Make machines react smoothly instead of jerking around.',
                ids: ['embedded', 'control'],
                milestone: 'Tune a PID loop that holds a motor at a target speed.'
            },
            {
                title: 'Autonomy',
                goal: 'Combine sensing, control and decisions into one robot.',
                ids: ['robotics'],
                milestone: 'Map out the sense → think → act loop for a robot you would like to build.'
            }
        ],
        capstone: {
            title: 'Obstacle-avoiding robot car',
            pitch: 'Build (or simulate) a small car that drives on its own, sees obstacles and steers around them.',
            build: [
                'Microcontroller-driven motors with distance sensors.',
                'A control loop that keeps the car steady and responsive.',
                'A simple decision layer: drive, slow, turn, reverse.'
            ],
            stretch: 'Add line-following or a basic map of where it has been.'
        }
    },

    'Bioinformatics': {
        stages: [
            {
                title: 'Programming',
                goal: 'Learn to automate what would take a lab weeks by hand.',
                ids: ['programming', 'python'],
                milestone: 'Write a script that reads a DNA sequence file and counts each base.'
            },
            {
                title: 'Biology + statistics',
                goal: 'Know what the data means and when a result is real.',
                ids: ['bio', 'prob'],
                milestone: 'Explain gene expression in plain words and run a t-test on sample expression data.'
            },
            {
                title: 'Bioinformatics in practice',
                goal: 'Use computation to answer biological questions.',
                ids: ['bioinfo', 'ml'],
                milestone: 'Cluster a small gene-expression dataset and interpret the groups.'
            }
        ],
        capstone: {
            title: 'Gene expression explorer',
            pitch: 'Take a public dataset comparing healthy and diseased samples and find which genes behave differently.',
            build: [
                'Clean and normalise a public expression dataset (e.g. from GEO).',
                'Find differentially expressed genes with proper statistics.',
                'Visualise results with a volcano plot and a heatmap.'
            ],
            stretch: 'Train a classifier that predicts healthy vs diseased from expression alone.'
        }
    },

    'Cybersecurity & Cryptography': {
        stages: [
            {
                title: 'How computers work',
                goal: 'You can only protect what you understand.',
                ids: ['programming', 'systems', 'os'],
                milestone: 'Explain processes, memory and permissions by poking around your own OS.'
            },
            {
                title: 'How machines talk',
                goal: 'Follow data as it crosses a network.',
                ids: ['network'],
                milestone: 'Capture your own traffic in Wireshark and label each protocol you see.'
            },
            {
                title: 'Security foundations',
                goal: 'Learn attacks, defences and the math that keeps secrets.',
                ids: ['security', 'cryptography'],
                milestone: 'Implement a Caesar and a Vigenère cipher, then break them.'
            },
            {
                title: 'Building securely',
                goal: 'Write code that does not hand attackers the keys.',
                ids: ['secure-coding'],
                milestone: 'Find and fix an SQL injection in a deliberately vulnerable practice app.'
            }
        ],
        capstone: {
            title: 'Secure password vault',
            pitch: 'Build a small password manager that stores secrets encrypted, then attack it yourself.',
            build: [
                'Derive keys from a master password with a proper KDF (e.g. Argon2 or PBKDF2).',
                'Encrypt entries with an authenticated cipher (e.g. AES-GCM) using a vetted library.',
                'Write a threat model: what you protect against and what you do not.'
            ],
            stretch: 'Run a basic security audit on it (or ask a friend to) and fix what you find.'
        }
    },

    'Game & Graphics Programming': {
        stages: [
            {
                title: 'Programming core',
                goal: 'Get fluent in the language most engines are built in.',
                ids: ['programming', 'cpp'],
                milestone: 'Build a text-based game in C++ with a game loop.'
            },
            {
                title: 'Math and algorithms',
                goal: 'Vectors, matrices and fast algorithms are the engine underneath.',
                ids: ['linear', 'algorithms'],
                milestone: 'Write 2D collision detection and pathfinding (A*) on a grid.'
            },
            {
                title: 'Graphics',
                goal: 'Learn how pixels get drawn, lit and animated.',
                ids: ['graphics'],
                milestone: 'Render a spinning, lit 3D cube with a graphics API.'
            },
            {
                title: 'Building for players',
                goal: 'Structure a real codebase and design for how people play.',
                ids: ['software', 'hci'],
                milestone: 'Playtest a prototype with 3 people and change one thing based on what they did.'
            }
        ],
        capstone: {
            title: 'A small, complete game',
            pitch: 'Ship a finished 2D or simple 3D game with a start screen, a goal and an end.',
            build: [
                'Your own game loop, input handling and collision.',
                'At least one system built from scratch (physics, AI enemies or lighting).',
                'A build other people can download and play.'
            ],
            stretch: 'Write a short postmortem: what worked, what you would cut, what you learned.'
        }
    },

    'Embedded Systems Engineer': {
        stages: [
            {
                title: 'Circuits and logic',
                goal: 'Understand the electricity and gates under every chip.',
                ids: ['circuits', 'digital'],
                milestone: 'Design a 4-bit counter in a logic simulator.'
            },
            {
                title: 'Inside the computer',
                goal: 'See how instructions, memory and registers fit together.',
                ids: ['computer-organization'],
                milestone: 'Trace one instruction through fetch, decode and execute on paper.'
            },
            {
                title: 'Microcontrollers and firmware',
                goal: 'Write the code that runs directly on hardware.',
                ids: ['microcontrollers', 'firmware'],
                milestone: 'Blink an LED by writing to registers directly, without the Arduino helper functions.'
            },
            {
                title: 'Embedded systems',
                goal: 'Combine timing, power and reliability into a real device.',
                ids: ['embedded'],
                milestone: 'Use interrupts and a timer to read a sensor at an exact rate.'
            }
        ],
        capstone: {
            title: 'Low-power environmental sensor',
            pitch: 'Build a battery-powered device that measures temperature and humidity and logs or transmits it.',
            build: [
                'Sensor drivers written against the datasheet.',
                'Sleep modes so it runs for days on a battery.',
                'Data logged to flash or sent over serial/Bluetooth.'
            ],
            stretch: 'Measure the real current draw and estimate battery life.'
        }
    },

    'Data Science & Analytics': {
        stages: [
            {
                title: 'Math and statistics',
                goal: 'Know when a pattern is real and when it is noise.',
                ids: ['math', 'prob'],
                milestone: 'Run an A/B test analysis by hand on a small dataset.'
            },
            {
                title: 'Programming',
                goal: 'Make data do what you want, fast.',
                ids: ['programming', 'python'],
                milestone: 'Clean a messy CSV with pandas and produce three clear charts.'
            },
            {
                title: 'Storing data',
                goal: 'Learn how data is organised, queried and scaled.',
                ids: ['database-design', 'bigdata'],
                milestone: 'Design a small database schema and answer five questions with SQL.'
            },
            {
                title: 'Insight and prediction',
                goal: 'Go from describing data to predicting with it.',
                ids: ['data', 'ml'],
                milestone: 'Build a model that predicts house prices and explain which features matter.'
            }
        ],
        capstone: {
            title: 'End-to-end analytics dashboard',
            pitch: 'Pick a real public dataset you care about and take it from raw files to insights people can explore.',
            build: [
                'Load the data into a proper database with a clean schema.',
                'Answer three specific questions with statistics, not vibes.',
                'Publish an interactive dashboard with your findings.'
            ],
            stretch: 'Add a prediction model and show how confident it is.'
        }
    },

    'Computer Architecture': {
        stages: [
            {
                title: 'Digital logic',
                goal: 'Everything a CPU does is built from gates.',
                ids: ['digital'],
                milestone: 'Build an adder and a multiplexer in a logic simulator.'
            },
            {
                title: 'Organisation and architecture',
                goal: 'Understand how a processor fetches, decodes and runs instructions.',
                ids: ['computer-organization', 'arch'],
                milestone: 'Design the datapath for a tiny 4-instruction CPU on paper.'
            },
            {
                title: 'Systems',
                goal: 'See how the OS and hardware cooperate.',
                ids: ['systems', 'os'],
                milestone: 'Measure cache effects by timing array loops with different strides.'
            },
            {
                title: 'Going parallel',
                goal: 'Learn how modern chips do many things at once.',
                ids: ['parallel'],
                milestone: 'Parallelise a slow loop with threads and measure the speed-up.'
            }
        ],
        capstone: {
            title: 'Build a CPU from gates',
            pitch: 'Design a simple working CPU in a logic simulator or HDL and run a program on it.',
            build: [
                'ALU, registers and control unit built from basic components.',
                'A small instruction set you define yourself.',
                'A test program (e.g. counting or Fibonacci) that runs on it.'
            ],
            stretch: 'Add pipelining or a cache and measure the difference.'
        }
    },

    'Networks & Cloud Computing': {
        stages: [
            {
                title: 'How networks work',
                goal: 'From signals to packets to the internet.',
                ids: ['networking', 'network'],
                milestone: 'Map every hop between your laptop and a website using traceroute.'
            },
            {
                title: 'Protocols and wireless',
                goal: 'Learn the rules devices follow to talk, wired and wireless.',
                ids: ['network-protocols', 'wireless'],
                milestone: 'Write a tiny chat app using raw TCP sockets.'
            },
            {
                title: 'Systems and software',
                goal: 'Build services that stay up.',
                ids: ['systems', 'software'],
                milestone: 'Build a small web API and containerise it with Docker.'
            },
            {
                title: 'Cloud',
                goal: 'Run things at scale without owning a single server.',
                ids: ['cloud'],
                milestone: 'Deploy your API to a cloud provider with automatic deploys from GitHub.'
            }
        ],
        capstone: {
            title: 'Scalable web service',
            pitch: 'Deploy a real service in the cloud that survives traffic spikes and failures.',
            build: [
                'A containerised API with a database behind it.',
                'Automated deploys (CI/CD) from your repository.',
                'Monitoring that shows requests, errors and response times.'
            ],
            stretch: 'Load-test it, find the bottleneck and fix it.'
        }
    },

    'AI & Computer Vision': {
        stages: [
            {
                title: 'Math foundations',
                goal: 'Learn the linear algebra that images and models run on.',
                ids: ['math', 'linear'],
                milestone: 'Implement image convolution from scratch with NumPy.'
            },
            {
                title: 'Code and data',
                goal: 'Wrangle image datasets confidently.',
                ids: ['python', 'data'],
                milestone: 'Build a labelled image dataset of your own (even 200 photos).'
            },
            {
                title: 'Machine and deep learning',
                goal: 'Train models that learn features on their own.',
                ids: ['ml', 'dl'],
                milestone: 'Train a CNN on CIFAR-10 and visualise what its filters learned.'
            },
            {
                title: 'Vision applications',
                goal: 'Detect, segment and understand what is in an image.',
                ids: ['computer-vision', 'imaging'],
                milestone: 'Run a pretrained object detector on your own photos and evaluate it.'
            }
        ],
        capstone: {
            title: 'Real-time object detector',
            pitch: 'Build an app that recognises a set of objects you choose, live from a webcam.',
            build: [
                'Fine-tune a detection model on your own labelled images.',
                'Run it live on webcam video with bounding boxes and labels.',
                'Report precision and recall per object class.'
            ],
            stretch: 'Make it run fast enough on a laptop CPU or a phone.'
        }
    },

    'Hardware Design & FPGA': {
        stages: [
            {
                title: 'Electrical foundations',
                goal: 'Understand voltage, current and real components.',
                ids: ['circuits', 'electrical', 'analog'],
                milestone: 'Design and simulate an amplifier circuit.'
            },
            {
                title: 'Digital design',
                goal: 'Think in gates, flip-flops and state machines.',
                ids: ['digital'],
                milestone: 'Design a traffic-light state machine on paper, then in a simulator.'
            },
            {
                title: 'FPGA and HDL',
                goal: 'Describe hardware in code and load it onto real chips.',
                ids: ['fpga'],
                milestone: 'Write Verilog/VHDL for a counter and run it on an FPGA or simulator.'
            },
            {
                title: 'Chip design',
                goal: 'See how designs become silicon.',
                ids: ['vlsi'],
                milestone: 'Walk through the VLSI design flow and lay out a simple gate.'
            }
        ],
        capstone: {
            title: 'FPGA game or signal processor',
            pitch: 'Implement something real in hardware: a VGA game like Pong, or a digital audio filter.',
            build: [
                'Modular HDL design with a testbench for each module.',
                'Timing that meets the clock constraints.',
                'A working demo on an FPGA board (or full simulation with waveforms).'
            ],
            stretch: 'Compare its speed or power to the same thing done in software.'
        }
    },

    'Scientific Computing': {
        stages: [
            {
                title: 'Math foundations',
                goal: 'Learn the math most scientific models are written in.',
                ids: ['math', 'calculus', 'linear'],
                milestone: 'Solve a system of linear equations by hand, then in code.'
            },
            {
                title: 'Programming',
                goal: 'Write numerical code that is correct and fast.',
                ids: ['programming', 'python'],
                milestone: 'Write a numerical integrator and compare it to the exact answer.'
            },
            {
                title: 'Optimisation',
                goal: 'Find the best answer when there are millions of options.',
                ids: ['optimization'],
                milestone: 'Implement gradient descent and use it to fit a curve to data.'
            },
            {
                title: 'Modelling real systems',
                goal: 'Use simulation to study things you cannot easily experiment on.',
                ids: ['computational'],
                milestone: 'Simulate a predator–prey population model and explore its parameters.'
            }
        ],
        capstone: {
            title: 'Physics or epidemic simulation',
            pitch: 'Simulate a real system (planets, heat flow or a disease spreading) and test it against reality.',
            build: [
                'A numerical solver you implemented and validated.',
                'Experiments that vary parameters and visualise the results.',
                'A comparison against real data or a known analytic solution.'
            ],
            stretch: 'Speed it up 10× with vectorisation or parallelism and show the benchmark.'
        }
    },

    'Software Engineering': {
        stages: [
            {
                title: 'Programming core',
                goal: 'Write code that works and that you can read next month.',
                ids: ['programming', 'cpp'],
                milestone: 'Build a command-line to-do app with saving to a file.'
            },
            {
                title: 'Algorithms and data structures',
                goal: 'Pick the right tool so programs stay fast as they grow.',
                ids: ['datastruct', 'algorithms'],
                milestone: 'Implement a hash map and a priority queue, with tests.'
            },
            {
                title: 'Systems',
                goal: 'Understand what your code is really doing underneath.',
                ids: ['systems', 'os'],
                milestone: 'Write a tiny shell that runs commands and handles pipes.'
            },
            {
                title: 'Engineering practice',
                goal: 'Design, test and maintain software with other people.',
                ids: ['software'],
                milestone: 'Contribute a fix or feature to an open-source project.'
            }
        ],
        capstone: {
            title: 'A real app with a real user',
            pitch: 'Build and ship software someone other than you actually uses.',
            build: [
                'Clear architecture with separated modules.',
                'Automated tests and continuous integration.',
                'A README, issue tracker and at least one release.'
            ],
            stretch: 'Collect feedback from users and ship a second version based on it.'
        }
    },

    'Human-Computer Interaction': {
        stages: [
            {
                title: 'Building things',
                goal: 'Be able to make the interfaces you imagine.',
                ids: ['programming', 'software'],
                milestone: 'Build a small interactive web page from scratch.'
            },
            {
                title: 'People and design',
                goal: 'Learn how people perceive, think and get confused.',
                ids: ['hci'],
                milestone: 'Run a usability test on an app you use daily and list 5 problems.'
            },
            {
                title: 'Visuals and evidence',
                goal: 'Design visually and back decisions with data.',
                ids: ['graphics', 'data'],
                milestone: 'Redesign a confusing chart and test which version people read faster.'
            }
        ],
        capstone: {
            title: 'User-tested redesign',
            pitch: 'Pick a real, frustrating interface and redesign it, with evidence that your version is better.',
            build: [
                'Interview or observe at least 5 real users of the original.',
                'Prototype your redesign and make it clickable.',
                'Run the same tasks on both versions and compare time and errors.'
            ],
            stretch: 'Make it fully accessible (keyboard, screen reader, contrast) and test that too.'
        }
    },

    'Power & Electronics': {
        stages: [
            {
                title: 'Circuit foundations',
                goal: 'Voltage, current, resistance and how circuits behave.',
                ids: ['circuits', 'electrical'],
                milestone: 'Analyse and simulate an RC circuit charging.'
            },
            {
                title: 'Analog and digital',
                goal: 'Work with real signals and the logic that controls them.',
                ids: ['analog', 'digital'],
                milestone: 'Build (or simulate) a transistor switch controlled by a logic signal.'
            },
            {
                title: 'Power electronics',
                goal: 'Convert and control energy efficiently.',
                ids: ['power'],
                milestone: 'Simulate a buck converter and measure its efficiency.'
            }
        ],
        capstone: {
            title: 'Solar charge controller',
            pitch: 'Design a circuit that safely charges a battery from a small solar panel.',
            build: [
                'A converter stage that regulates voltage and current.',
                'Protection against overcharge and reverse polarity.',
                'Measurements of efficiency at different light levels.'
            ],
            stretch: 'Add maximum power point tracking (MPPT) with a microcontroller.'
        }
    }
};

// Fallback for any pathway added later without a hand-written roadmap.
const buildRoadmap = (path) => {
    const ids = path.ids.filter((id) => getNode(id));
    const custom = ROADMAPS[path.title];

    if (custom) {
        const stages = custom.stages
            .map((stage) => ({ ...stage, ids: stage.ids.filter((id) => getNode(id)) }))
            .filter((stage) => stage.ids.length);

        // Anything in the pathway not placed in a stage goes in the last one.
        const placed = new Set(stages.flatMap((stage) => stage.ids));
        const leftover = ids.filter((id) => !placed.has(id));
        if (leftover.length && stages.length) {
            stages[stages.length - 1].ids.push(...leftover);
        }

        return { stages, capstone: custom.capstone };
    }

    const names = ['Foundations', 'Core skills', 'Applied specialization', 'Build & deepen'];
    const goals = [
        'Build the prerequisites and vocabulary.',
        'Learn the main methods and tools.',
        'Connect concepts to practical problems.',
        'Consolidate through practice and further study.'
    ];

    const stages = Array.from({ length: Math.ceil(ids.length / 3) }, (_, i) => ({
        title: names[Math.min(i, names.length - 1)],
        goal: goals[Math.min(i, goals.length - 1)],
        ids: ids.slice(i * 3, i * 3 + 3)
    }));

    return {
        stages,
        capstone: {
            title: `${path.title} capstone`,
            pitch: 'Build a small project that combines the concepts from this pathway.',
            build: [
                'Make a demo that solves a real, narrow problem in this field.',
                'Write a README explaining the concepts and how to run it.',
                'Extend it with a measurable improvement or comparison.'
            ],
            stretch: 'Share it publicly and write up what you learned.'
        }
    };
};

function App() {
    const graphRef = useRef(null);
    const cyRef = useRef(null);

    // ========================================
    // RESPONSIVE STATE
    // ========================================

    const [isMobile, setIsMobile] = useState(getIsMobile);

    // On mobile, initially show only the map sidebar.
    // On desktop, initially show both panels.
    const [showSidebar, setShowSidebar] = useState(true);
    const [showDetail, setShowDetail] = useState(!getIsMobile());

    useEffect(() => {
        const mediaQuery = window.matchMedia('(max-width: 690px)');

        const handleChange = (event) => {
            setIsMobile(event.matches);

            if (event.matches) {
                // Mobile: one sidebar at a time.
                setShowSidebar(true);
                setShowDetail(false);
            } else {
                // Desktop: both panels can be visible.
                setShowSidebar(true);
                setShowDetail(true);
            }
        };

        mediaQuery.addEventListener('change', handleChange);

        return () => {
            mediaQuery.removeEventListener('change', handleChange);
        };
    }, []);

    // ========================================
    // GENERAL STATE
    // ========================================

    const [selected, setSelected] = useState('root');
    const [search, setSearch] = useState('');
    const [activeBranch, setActiveBranch] = useState('all');
    const [showBranchMenu, setShowBranchMenu] = useState(false);

    const [activePath, setActivePath] = useState(null);
    const [view, setView] = useState('map');

    const [savedIds, setSavedIds] = useState(() => {
        const valid = new Set(nodes.map((node) => node.id));
        const read = (key) => {
            try {
                const raw = JSON.parse(localStorage.getItem(key) || '[]');
                return Array.isArray(raw) ? raw : [];
            } catch {
                return [];
            }
        };

        // 'skilltree-saved-v2' is from the older version; merge it in.
        return [...new Set([
            ...read('skilltree-saved'),
            ...read('skilltree-saved-v2')
        ])].filter((id) => typeof id === 'string' && valid.has(id));
    });

    const [pathDetail, setPathDetail] = useState(null);
    const searchInputRef = useRef(null);

    // ========================================
    // ACCOUNTS (Supabase) + GUEST MODE
    // ========================================

    const [authMode, setAuthMode] = useState('welcome');
    const [authEmail, setAuthEmail] = useState('');
    const [authPassword, setAuthPassword] = useState('');
    const [authBusy, setAuthBusy] = useState(false);
    const [authMessage, setAuthMessage] = useState('');
    const [authUser, setAuthUser] = useState(null);
    const [authChecked, setAuthChecked] = useState(!authConfigured);
    const [guestMode, setGuestMode] = useState(() => {
        try {
            return localStorage.getItem('skilltree-guest') === 'true';
        } catch {
            return false;
        }
    });

    useEffect(() => {
        if (!authConfigured) return;

        supabase.auth.getSession().then(({ data }) => {
            setAuthUser(data.session?.user || null);
            setAuthChecked(true);
        });

        const {
            data: { subscription }
        } = supabase.auth.onAuthStateChange((_event, session) => {
            setAuthUser(session?.user || null);
        });

        return () => subscription.unsubscribe();
    }, []);

    const openAuth = (mode) => {
        setAuthMessage('');
        setAuthMode(mode);
    };

    const submitAuth = async (event) => {
        event.preventDefault();
        setAuthMessage('');

        if (!authConfigured) {
            setAuthMessage(
                'Account sign-in is not configured yet. Guest mode works now; add your Supabase keys to enable accounts.'
            );
            return;
        }

        setAuthBusy(true);

        try {
            const result = authMode === 'signup'
                ? await supabase.auth.signUp({ email: authEmail, password: authPassword })
                : await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword });

            if (result.error) throw result.error;

            if (authMode === 'signup' && !result.data.session) {
                setAuthMessage(
                    'Account created! Check your email for a verification link, then log in.'
                );
            } else {
                setAuthPassword('');
                setGuestMode(false);
                localStorage.removeItem('skilltree-guest');
                setAuthMode('welcome');
            }
        } catch (error) {
            setAuthMessage(error.message || 'Authentication failed. Please try again.');
        } finally {
            setAuthBusy(false);
        }
    };

    const enterGuest = () => {
        setGuestMode(true);
        localStorage.setItem('skilltree-guest', 'true');
        setAuthMode('welcome');
    };

    const signOut = async () => {
        if (authConfigured) await supabase.auth.signOut();

        setAuthUser(null);
        setGuestMode(false);
        localStorage.removeItem('skilltree-guest');
        setAuthMode('welcome');
    };

    // Welcome screen shows until you log in or pick guest.
    // (Waits for the session check so logged-in users don't see a flash.)
    const showAuth =
        authMode !== 'welcome' ||
        (authChecked && !authUser && !guestMode);

    // ========================================
    // SETTINGS STATE (saved across refreshes)
    // ========================================

    const [settings, setSettings] = useState(loadSettings);
    const [showSettings, setShowSettings] = useState(false);

    const updateSetting = (key, value) => {
        setSettings((previous) => ({ ...previous, [key]: value }));
    };

    const resetSettings = () => setSettings({ ...DEFAULT_SETTINGS });

    useEffect(() => {
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        } catch {
            // Storage blocked (private mode etc.) — settings still work for this visit.
        }

        const root = document.documentElement;
        const accent = ACCENTS[settings.accent] || ACCENTS.mint;

        root.dataset.theme = settings.theme;
        root.dataset.ui = settings.ui;
        root.style.setProperty('--accent', accent.color);
        root.style.setProperty('--accent-soft', accent.soft);
        root.style.colorScheme = settings.theme;
    }, [settings]);

    useEffect(() => {
        const onKey = (event) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                searchInputRef.current?.focus();
                searchInputRef.current?.select();
            }
        };

        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    useEffect(() => {
        if (!showSettings) return;

        const onKey = (event) => {
            if (event.key === 'Escape') setShowSettings(false);
        };

        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [showSettings]);

    // ========================================
    // MOBILE PANEL CONTROLS
    // ========================================

    const toggleMapSidebar = () => {
        if (isMobile) {
            if (showSidebar) {
                setShowSidebar(false);
            } else {
                setShowSidebar(true);
                setShowDetail(false);
            }
        } else {
            setShowSidebar((previous) => !previous);
        }
    };

    const toggleDetailSidebar = () => {
        if (isMobile) {
            if (showDetail) {
                setShowDetail(false);
            } else {
                setShowDetail(true);
                setShowSidebar(false);
            }
        } else {
            setShowDetail((previous) => !previous);
        }
    };

    const openDetails = () => {
        setShowDetail(true);

        if (isMobile) {
            setShowSidebar(false);
        }
    };

    const openMapSidebar = () => {
        setShowSidebar(true);

        if (isMobile) {
            setShowDetail(false);
        }
    };

    // ========================================
    // SELECTED NODE AND CONNECTIONS
    // ========================================

    const selectedNode = getNode(selected) || nodes[0];

    const connected = edges
        .filter(
            (edge) => edge[0] === selected || edge[1] === selected
        )
        .map((edge) => {
            const id = edge[0] === selected ? edge[1] : edge[0];
            return getNode(id);
        })
        .filter(Boolean);

    // ========================================
    // SEARCH
    // ========================================

    const searchResults = useMemo(() => {
        const query = search.trim().toLowerCase();

        if (!query) return [];

        return nodes.filter((node) => {
            const branchName = getBranch(node.branch)?.name || '';

            const resourceTitles = (node.resources || [])
                .map((resource) => resource.title);

            const resourceTypes = (node.resources || [])
                .map((resource) => resource.type);

            const content = [
                node.label,
                node.desc || '',
                node.branch || '',
                branchName,
                node.type || '',
                ...resourceTitles,
                ...resourceTypes
            ].join(' ').toLowerCase();

            return content.includes(query);
        });
    }, [search]);

    // ========================================
    // CYTOSCAPE INITIALIZATION
    // ========================================

    useEffect(() => {
        if (!graphRef.current || cyRef.current) return;

        const elements = [
            ...nodes.map((node) => ({
                data: {
                    id: node.id,
                    label: node.label,
                    branch: node.branch,
                    type: node.type || 'concept',
                    color: nodeColor(node.branch)
                }
            })),

            ...edges
                .filter(
                    (edge) =>
                        getNode(edge[0]) && getNode(edge[1])
                )
                .map((edge, index) => ({
                    data: {
                        id: `e${index}`,
                        source: edge[0],
                        target: edge[1]
                    }
                }))
        ];

        const cy = cytoscape({
            container: graphRef.current,
            elements,

            userZoomingEnabled: true,
            userPanningEnabled: true,
            wheelSensitivity: 0.5,
            minZoom: MIN_ZOOM,
            maxZoom: MAX_ZOOM,

            boxSelectionEnabled: true,
            autoungrabify: false,
            autounselectify: false,

            style: buildGraphStyle(settings.theme, settings.accent),

            // Real layout runs in the layout effect below,
            // so it always matches the saved structure setting.
            layout: { name: 'preset', fit: false }
        });

        cy.on('tap', 'node', (event) => {
            const id = event.target.id();

            setSelected(id);
            setActivePath(null);
            openDetails();
        });

        cy.on('tap', (event) => {
            if (event.target === cy) {
                setSelected('root');
                setActivePath(null);
            }
        });

        cyRef.current = cy;

        requestAnimationFrame(() => {
            if (!cy.destroyed()) {
                cy.resize();
                cy.fit(undefined, 65);
            }
        });

        return () => {
            cy.destroy();
            cyRef.current = null;
        };
    }, []);

    // ========================================
    // APPLY SKILL MAP STRUCTURE (LAYOUT)
    // ========================================

    const layoutRef = useRef(null);

    useEffect(() => {
        const cy = cyRef.current;
        if (!cy) return;

        layoutRef.current?.stop();
        cy.resize(); // in case the canvas was just un-hidden

        const layout = cy.layout(getLayoutOptions(settings.layout, cy));
        layoutRef.current = layout;
        layout.run();

        return () => layout.stop();
    }, [settings.layout]);

    // ========================================
    // APPLY THEME + ACCENT TO THE GRAPH
    // ========================================

    useEffect(() => {
        const cy = cyRef.current;
        if (!cy) return;

        cy.style(buildGraphStyle(settings.theme, settings.accent));
    }, [settings.theme, settings.accent]);

    // ========================================
    // RESIZE GRAPH WHEN PANELS CHANGE
    // ========================================

    useEffect(() => {
        const frame = requestAnimationFrame(() => {
            cyRef.current?.resize();
        });

        const timer = setTimeout(() => {
            cyRef.current?.resize();
        }, 320);

        return () => {
            cancelAnimationFrame(frame);
            clearTimeout(timer);
        };
    }, [showSidebar, showDetail, isMobile, view]);

    // When the map becomes visible again, Cytoscape needs its real size
    // back. If a pathway was just launched, re-frame it now that the
    // canvas can actually be measured.
    useEffect(() => {
        if (view !== 'map') return;

        const frame = requestAnimationFrame(() => {
            const cy = cyRef.current;
            if (!cy) return;

            cy.resize();

            if (activePath) {
                const pathNodes = cy.nodes().filter((node) =>
                    activePath.ids.includes(node.id())
                );

                if (pathNodes.length) cy.fit(pathNodes, 100);
            }
        });

        return () => cancelAnimationFrame(frame);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view]);

    // ========================================
    // GRAPH FILTERING AND HIGHLIGHTING
    // ========================================

    useEffect(() => {
        const cy = cyRef.current;
        if (!cy) return;

        cy.elements().removeClass(
            'dim match path-node path-edge filtered-out'
        );

        if (activeBranch !== 'all') {
            cy.nodes().forEach((node) => {
                if (
                    node.data('branch') !== activeBranch &&
                    node.id() !== 'root'
                ) {
                    node.addClass('filtered-out');
                }
            });
        }

        if (search.trim()) {
            const matchingIds = new Set(
                searchResults.map((node) => node.id)
            );

            cy.nodes().forEach((node) => {
                if (matchingIds.has(node.id())) {
                    node.removeClass('dim');
                    node.addClass('match');
                } else if (!node.hasClass('filtered-out')) {
                    node.addClass('dim');
                }
            });
        }

        if (activePath) {
            const pathIds = new Set(activePath.ids);

            cy.nodes().forEach((node) => {
                if (pathIds.has(node.id())) {
                    node.removeClass('dim filtered-out');
                    node.addClass('path-node');
                } else {
                    node.addClass('dim');
                }
            });

            cy.edges().forEach((edge) => {
                const source = edge.source().id();
                const target = edge.target().id();

                if (
                    pathIds.has(source) &&
                    pathIds.has(target)
                ) {
                    edge.addClass('path-edge');
                }
            });
        }

        cy.resize();
    }, [activeBranch, searchResults, search, activePath]);

    // ========================================
    // ZOOM CONTROLS
    // ========================================

    const zoomIn = () => {
        const cy = cyRef.current;
        if (!cy) return;

        cy.zoom({
            level: Math.min(cy.zoom() * ZOOM_STEP, MAX_ZOOM),
            renderedPosition: {
                x: cy.width() / 2,
                y: cy.height() / 2
            }
        });
    };

    const zoomOut = () => {
        const cy = cyRef.current;
        if (!cy) return;

        cy.zoom({
            level: Math.max(cy.zoom() / ZOOM_STEP, MIN_ZOOM),
            renderedPosition: {
                x: cy.width() / 2,
                y: cy.height() / 2
            }
        });
    };

    const fitMap = () => {
        const cy = cyRef.current;
        if (!cy) return;

        cy.fit(undefined, 70);
    };

    // ========================================
    // FOCUS NODE
    // ========================================

    const focusNode = (id) => {
        setView('map');
        setSelected(id);
        setSearch('');
        setActivePath(null);
        openDetails();

        const cy = cyRef.current;
        if (!cy) return;

        const node = cy.getElementById(id);

        if (node.length) {
            if (
                activeBranch !== 'all' &&
                node.data('branch') !== activeBranch
            ) {
                setActiveBranch('all');
            }

            node.select();

            cy.animate(
                {
                    center: { eles: node },
                    zoom: Math.max(cy.zoom(), 1.5)
                },
                { duration: 350 }
            );
        }
    };

    // ========================================
    // SEARCH KEYBOARD CONTROLS
    // ========================================

    const handleSearchKeyDown = (event) => {
        if (
            event.key === 'Enter' &&
            searchResults.length > 0
        ) {
            focusNode(searchResults[0].id);
        }

        if (event.key === 'Escape') {
            setSearch('');
        }
    };

    // ========================================
    // PATHWAY EXPLORATION
    // ========================================

    const runPath = (path) => {
        setActiveBranch('all');
        setActivePath(path);
        setSelected(path.ids[path.ids.length - 1]);
        setView('map');
        openDetails();

        const cy = cyRef.current;
        if (!cy) return;

        const pathNodes = cy.nodes().filter((node) =>
            path.ids.includes(node.id())
        );

        cy.animate(
            {
                fit: {
                    eles: pathNodes,
                    padding: 100
                }
            },
            { duration: 450 }
        );
    };

    // ========================================
    // SAVED SKILLS
    // ========================================

    const saveSkill = (id) => {
        if (!getNode(id)) return;

        setSavedIds((previous) =>
            previous.includes(id)
                ? previous.filter((savedId) => savedId !== id)
                : [...previous, id]
        );
    };

    useEffect(() => {
        try {
            localStorage.setItem('skilltree-saved', JSON.stringify(savedIds));
            localStorage.removeItem('skilltree-saved-v2'); // migrated
        } catch {
            // storage blocked
        }
    }, [savedIds]);

    // ========================================
    // PATHWAY ROADMAP PAGE
    // ========================================

    const openPathDetail = (path) => {
        const ids = path.ids.filter((id) => getNode(id));

        setPathDetail({ ...path, ids });
        setActivePath(null);
        setSearch('');
        setView('path-detail');
    };


    const isMac =
        typeof navigator !== 'undefined' &&
        /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

    // ========================================
    // RENDER
    // ========================================

    return (
        <div className="app-shell">

            <header className="topbar">
                <div className="brand">
                    <div className="brand-mark">
                        <Network size={18} />
                    </div>

                    <span>
                        skill
                        <span className="brand-accent">tree</span>
                    </span>

                    <span className="beta">BETA</span>
                </div>

                <label className="top-search" htmlFor="skill-search">
                    <Search size={15} />

                    <input
                        ref={searchInputRef}
                        id="skill-search"
                        type="text"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                        onKeyDown={handleSearchKeyDown}
                        placeholder="Search concepts, skills, specializations..."
                        autoComplete="off"
                    />

                    {!search && <kbd>{isMac ? '⌘K' : 'Ctrl K'}</kbd>}

                    {search && (
                        <button
                            type="button"
                            className="clear"
                            onClick={() => setSearch('')}
                            aria-label="Clear search"
                        >
                            <X size={14} />
                        </button>
                    )}
                </label>

                <div className="top-actions">
                    <button
                        className="icon-btn"
                        title={showSidebar ? "Close map sidebar" : "Open map sidebar"}
                        aria-label={showSidebar ? "Close map sidebar" : "Open map sidebar"}
                        onClick={toggleMapSidebar}
                    >
                        {showSidebar
                            ? <PanelLeftClose size={17} />
                            : <PanelLeftOpen size={17} />
                        }
                    </button>

                    <button
                        className="icon-btn"
                        title={showDetail ? "Close details panel" : "Open details panel"}
                        aria-label={showDetail ? "Close details panel" : "Open details panel"}
                        onClick={toggleDetailSidebar}
                    >
                        {showDetail
                            ? <PanelRightClose size={17} />
                            : <PanelRightOpen size={17} />
                        }
                    </button>

                    <button
                        className="icon-btn hide-mobile"
                        title="Explore pathways"
                        onClick={() =>
                            setView(view === 'paths' ? 'map' : 'paths')
                        }
                    >
                        <Compass size={17} />
                    </button>

                    <button
                        className={`icon-btn ${showSettings ? 'icon-btn-active' : ''}`}
                        title="Settings"
                        aria-label="Open settings"
                        aria-expanded={showSettings}
                        onClick={() => setShowSettings((previous) => !previous)}
                    >
                        <Settings size={17} />
                    </button>

                    <button
                        className="avatar"
                        title={authUser?.email || 'Guest account'}
                        aria-label="Account"
                        onClick={() => openAuth(authUser ? 'account' : 'login')}
                    >
                        {authUser?.email?.[0]?.toUpperCase() || 'G'}
                    </button>
                </div>
            </header>

            <div className="workspace">

                {/* LEFT SIDEBAR */}

                <aside className={`sidebar ${showSidebar ? '' : 'sidebar-collapsed'}`}>
                    <div className="side-head">
                        <span className="side-title">YOUR MAP</span>

                        <div className="side-head-actions">
                            <button
                                className="small-btn"
                                onClick={() => setView('paths')}
                            >
                                <Lightbulb size={14} />
                                Discover
                            </button>

                            <button
                                className="close-panel"
                                onClick={() => setShowSidebar(false)}
                                title="Collapse map sidebar"
                                aria-label="Collapse map sidebar"
                            >
                                <PanelLeftClose size={16} />
                            </button>
                        </div>
                    </div>

                    <div className="side-nav">
                        <button
                            className={`nav-item ${view === 'map' ? 'active' : ''
                                }`}
                            onClick={() => setView('map')}
                        >
                            <Network size={16} />
                            Skill map
                            <span className="nav-count">
                                {nodes.length}
                            </span>
                        </button>

                        <button
                            className={`nav-item ${view === 'paths' || view === 'path-detail' ? 'active' : ''
                                }`}
                            onClick={() => setView('paths')}
                        >
                            <GitBranch size={16} />
                            Pathways
                        </button>

                        <button
                            className={`nav-item ${view === 'saved' ? 'active' : ''
                                }`}
                            onClick={() => setView('saved')}
                        >
                            <Star size={16} />
                            Saved skills
                        </button>
                    </div>

                    <div className="side-divider" />

                    <div className="side-head">
                        <span className="side-title">
                            EXPLORE BRANCHES
                        </span>

                        <button
                            className="filter-mini"
                            onClick={() => setActiveBranch('all')}
                            title="Clear filters"
                        >
                            <SlidersHorizontal size={14} />
                        </button>
                    </div>

                    <div className="branch-list">
                        <button
                            className={`branch-row ${activeBranch === 'all' ? 'chosen' : ''
                                }`}
                            onClick={() => {
                                setActiveBranch('all');
                                setActivePath(null);
                                setView('map');
                            }}
                        >
                            <span className="branch-dot all-dot" />
                            All branches

                            <span className="branch-number">
                                {nodes.length}
                            </span>
                        </button>

                        {branches.map((branch) => (
                            <button
                                key={branch.id}
                                className={`branch-row ${activeBranch === branch.id ? 'chosen' : ''
                                    }`}
                                onClick={() => {
                                    setActiveBranch(
                                        activeBranch === branch.id
                                            ? 'all'
                                            : branch.id
                                    );

                                    setActivePath(null);
                                    setView('map');
                                }}
                            >
                                <span
                                    className="branch-dot"
                                    style={{ background: branch.color }}
                                />

                                <span>{branch.name}</span>

                                <span className="branch-number">
                                    {
                                        nodes.filter(
                                            (node) =>
                                                node.branch === branch.id
                                        ).length
                                    }
                                </span>
                            </button>
                        ))}
                    </div>

                    <div className="side-bottom">
                        <div className="tiny-card">
                            <div className="tiny-icon">
                                <Layers size={16} />
                            </div>

                            <div>
                                <b>Curiosity is a skill.</b>
                                <p>
                                    Follow a connection and see
                                    where it leads.
                                </p>
                            </div>
                        </div>

                        <div className="side-foot">
                            <span>{nodes.length} concepts</span>
                            <span>·</span>
                            <span>{branches.length} branches</span>
                        </div>

                        <button
                            className="side-settings-btn"
                            onClick={() => setShowSettings(true)}
                        >
                            <Settings size={14} />
                            Settings
                        </button>

                        <div className="copyright">
                            © Ghalya Aboueleneen
                        </div>
                    </div>
                </aside>

                {/* MAIN AREA */}

                <main className="main-area">
                    <div className="canvas-head">
                        <div className="crumb">
                            <span>Explore</span>
                            <ChevronRight size={13} />

                            <b>
                                {view === 'map'
                                    ? 'Skill map'
                                    : view === 'paths'
                                        ? 'Pathways'
                                        : view === 'path-detail'
                                            ? 'Pathway plan'
                                            : 'Saved skills'
                                }
                            </b>
                        </div>

                        <div className="canvas-controls">
                            <div className="branch-filter">
                                <button
                                    className={`pill-control ${activeBranch !== 'all' ? 'selected' : ''
                                        }`}
                                    onClick={() =>
                                        setShowBranchMenu((previous) => !previous)
                                    }
                                >
                                    <Filter size={13} />

                                    {activeBranch === 'all'
                                        ? 'All Concepts'
                                        : getBranch(activeBranch)?.name
                                    }

                                    <ChevronDown size={13} />
                                </button>

                                {showBranchMenu && (
                                    <div className="branch-dropdown">
                                        <button
                                            className={
                                                activeBranch === 'all'
                                                    ? 'chosen'
                                                    : ''
                                            }
                                            onClick={() => {
                                                setActiveBranch('all');
                                                setActivePath(null);
                                                setShowBranchMenu(false);
                                            }}
                                        >
                                            <span className="branch-dot all-dot" />
                                            All Concepts
                                        </button>

                                        {branches.map((branch) => (
                                            <button
                                                key={branch.id}
                                                className={
                                                    activeBranch === branch.id
                                                        ? 'chosen'
                                                        : ''
                                                }
                                                onClick={() => {
                                                    setActiveBranch(branch.id);
                                                    setActivePath(null);
                                                    setView('map');
                                                    setShowBranchMenu(false);
                                                }}
                                            >
                                                <span
                                                    className="branch-dot"
                                                    style={{
                                                        background: branch.color
                                                    }}
                                                />
                                                {branch.name}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <button
                                className="pill-control"
                                onClick={fitMap}
                                title="Fit the entire map on screen"
                            >
                                <Layers size={13} />
                                Fit map
                            </button>

                            <button
                                className="pill-control zoom-control"
                                onClick={zoomIn}
                                title="Zoom in"
                            >
                                +
                            </button>

                            <button
                                className="pill-control zoom-control"
                                onClick={zoomOut}
                                title="Zoom out"
                            >
                                −
                            </button>
                        </div>
                    </div>

                    {/* SKILL MAP */}

                    {/*
                        Kept mounted and hidden instead of removed, so the
                        Cytoscape canvas survives a trip to Pathways/Saved.
                    */}
                    <div
                        className="graph-area"
                        style={view === 'map' ? undefined : { display: 'none' }}
                        aria-hidden={view !== 'map'}
                    >
                            <div
                                ref={graphRef}
                                className="cy-graph"
                            />

                            <div className="map-legend">
                                <div>
                                    <span
                                        className="legend-dot"
                                        style={{ background: '#9c79ff' }}
                                    />
                                    Math
                                </div>

                                <div>
                                    <span
                                        className="legend-dot"
                                        style={{ background: '#63d7bd' }}
                                    />
                                    CS
                                </div>

                                <div>
                                    <span
                                        className="legend-dot"
                                        style={{ background: '#f6bd60' }}
                                    />
                                    Hardware
                                </div>

                                <div>
                                    <span
                                        className="legend-dot"
                                        style={{ background: '#ff79b8' }}
                                    />
                                    AI / ML
                                </div>

                                <div>
                                    <span
                                        className="legend-dot"
                                        style={{ background: '#8be28b' }}
                                    />
                                    Neuro
                                </div>
                            </div>

                            <div className="graph-hint">
                                <span className="pulse" />
                                Scroll to zoom · Click a node to explore · Drag to rearrange
                            </div>

                            {search.trim() && (
                                <div className="search-popover">
                                    <div className="search-label">
                                        {searchResults.length > 0
                                            ? `${searchResults.length} MATCHING CONCEPTS`
                                            : 'NO RESULTS FOUND'
                                        }
                                    </div>

                                    {searchResults.length > 0 ? (
                                        searchResults.slice(0, 12).map((node) => (
                                            <button
                                                key={node.id}
                                                onClick={() => focusNode(node.id)}
                                            >
                                                <span
                                                    className="result-dot"
                                                    style={{
                                                        background: nodeColor(node.branch)
                                                    }}
                                                />

                                                <div>
                                                    <b>{node.label}</b>
                                                    <small>{node.desc}</small>
                                                </div>

                                                <ArrowUpRight size={14} />
                                            </button>
                                        ))
                                    ) : (
                                        <div className="search-empty">
                                            No matching concepts found.
                                            Try another keyword, branch,
                                            description or resource title.
                                        </div>
                                    )}
                                </div>
                            )}
                    </div>

                    {/* PATHWAYS */}

                    {view === 'paths' && (
                        <div className="content-scroll">
                            <div className="page-intro">
                                <div className="eyebrow">
                                    CONNECTIONS, NOT JUST CHECKLISTS
                                </div>

                                <h1>Follow a path.</h1>

                                <p>
                                    Explore combinations of interests
                                    that turn into real fields, projects
                                    and specializations.
                                </p>
                            </div>

                            <div className="path-grid">
                                {specialPaths.map((path) => (
                                    <button
                                        className="path-card"
                                        key={path.title}
                                        onClick={() => openPathDetail(path)}
                                    >
                                        <div className="path-icon">
                                            <GitBranch size={17} />
                                        </div>

                                        <h3>{path.title}</h3>
                                        <p>{path.desc}</p>

                                        <div className="path-tags">
                                            {path.ids.slice(0, 5).map((id) => (
                                                <span key={id}>
                                                    {getNode(id)?.label || id}
                                                </span>
                                            ))}

                                            {path.ids.length > 5 && (
                                                <span>
                                                    +{path.ids.length - 5}
                                                </span>
                                            )}
                                        </div>

                                        <div className="path-capstone">
                                            <Lightbulb size={12} />
                                            {buildRoadmap(path).stages.length} stages · Capstone:{' '}
                                            {buildRoadmap(path).capstone.title}
                                        </div>

                                        <div className="path-footer">
                                            View roadmap
                                            <ArrowUpRight size={14} />
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* PATHWAY ROADMAP */}

                    {view === 'path-detail' && pathDetail && (
                        <div className="content-scroll path-detail-page">
                            <button
                                className="path-back"
                                onClick={() => setView('paths')}
                            >
                                <ChevronRight size={14} />
                                Back to pathways
                            </button>

                            <div className="page-intro">
                                <div className="eyebrow">
                                    PERSONALIZED LEARNING ROADMAP
                                </div>

                                <h1>{pathDetail.title}</h1>
                                <p>{pathDetail.desc}</p>
                            </div>

                            {(() => {
                                const roadmap = buildRoadmap(pathDetail);

                                return (
                                    <div className="roadmap">
                                        <div className="roadmap-head">
                                            <h2>Your roadmap</h2>

                                            <span>
                                                {pathDetail.ids.length} concepts ·{' '}
                                                {roadmap.stages.length} stages · 1 capstone
                                            </span>
                                        </div>

                                        {roadmap.stages.map((stage, index) => (
                                            <section className="roadmap-stage" key={stage.title}>
                                                <div className="stage-rail">
                                                    <div className="stage-number">{index + 1}</div>
                                                </div>

                                                <div className="stage-content">
                                                    <div className="stage-kicker">
                                                        STAGE {index + 1}
                                                    </div>

                                                    <h3>{stage.title}</h3>
                                                    <p>{stage.goal}</p>

                                                    <div className="roadmap-concepts">
                                                        {stage.ids.map((id) => {
                                                            const node = getNode(id);
                                                            if (!node) return null;

                                                            return (
                                                                <button
                                                                    key={id}
                                                                    onClick={() => focusNode(id)}
                                                                    title={node.desc}
                                                                >
                                                                    <span
                                                                        className="branch-dot"
                                                                        style={{ background: nodeColor(node.branch) }}
                                                                    />
                                                                    {node.label}
                                                                    {savedIds.includes(id) && (
                                                                        <Star size={11} fill="currentColor" />
                                                                    )}
                                                                    <ArrowUpRight size={12} />
                                                                </button>
                                                            );
                                                        })}
                                                    </div>

                                                    {stage.milestone && (
                                                        <div className="stage-milestone">
                                                            <b>Milestone</b>
                                                            {stage.milestone}
                                                        </div>
                                                    )}
                                                </div>
                                            </section>
                                        ))}

                                        <section className="roadmap-project">
                                            <div className="stage-kicker">
                                                <Lightbulb size={13} />
                                                CAPSTONE PROJECT
                                            </div>

                                            <h3>{roadmap.capstone.title}</h3>
                                            <p>{roadmap.capstone.pitch}</p>

                                            <div className="capstone-label">What to build</div>
                                            <ul>
                                                {roadmap.capstone.build.map((item) => (
                                                    <li key={item}>{item}</li>
                                                ))}
                                            </ul>

                                            {roadmap.capstone.stretch && (
                                                <div className="stage-milestone">
                                                    <b>Stretch goal</b>
                                                    {roadmap.capstone.stretch}
                                                </div>
                                            )}

                                            <button
                                                className="primary"
                                                onClick={() => runPath(pathDetail)}
                                            >
                                                Explore this roadmap on the map
                                                <Network size={14} />
                                            </button>
                                        </section>
                                    </div>
                                );
                            })()}
                        </div>
                    )}

                    {/* SAVED SKILLS */}

                    {view === 'saved' && (
                        <div className="content-scroll">
                            <div className="page-intro">
                                <div className="eyebrow">
                                    YOUR LEARNING SPACE
                                </div>

                                <h1>Saved skills</h1>

                                <p>
                                    Save concepts you want to revisit.
                                    Saved skills stay in this browser.
                                </p>
                            </div>

                            {savedIds.length > 0 ? (
                                <div className="saved-grid">
                                    {savedIds.map((id) => {
                                        const node = getNode(id);
                                        if (!node) return null;

                                        return (
                                            <div className="saved-item" key={id}>
                                                <button
                                                    className="saved-open"
                                                    onClick={() => focusNode(id)}
                                                >
                                                    <span
                                                        className="branch-dot"
                                                        style={{
                                                            background: nodeColor(node.branch)
                                                        }}
                                                    />

                                                    <b>{node.label}</b>

                                                    <span>
                                                        {getBranch(node.branch)?.name}
                                                    </span>

                                                    <ArrowUpRight size={14} />
                                                </button>

                                                <button
                                                    className="saved-remove"
                                                    title="Remove saved skill"
                                                    aria-label={`Remove ${node.label} from saved skills`}
                                                    onClick={() => saveSkill(id)}
                                                >
                                                    <X size={14} />
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="empty-state">
                                    <Star size={24} />

                                    <h3>No saved skills yet</h3>

                                    <p>
                                        Open any concept on the map
                                        and save it for later.
                                    </p>

                                    <button
                                        className="primary"
                                        onClick={() => setView('map')}
                                    >
                                        Back to map
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </main>

                {/* RIGHT DETAILS PANEL */}

                <aside className={`detail-panel ${showDetail ? '' : 'detail-collapsed'}`}>
                    <div className="detail-top">
                        <div className="detail-kicker">
                            {selectedNode.type === 'special'
                                ? 'SPECIALIZATION'
                                : selectedNode.type === 'branch'
                                    ? 'BRANCH'
                                    : selectedNode.type === 'root'
                                        ? 'ROOT'
                                        : 'CONCEPT'
                            }

                            <span>·</span>
                            DETAILS
                        </div>

                        <button
                            className="close-panel"
                            onClick={() => setShowDetail(false)}
                            title="Close details"
                            aria-label="Close details panel"
                        >
                            <X size={16} />
                        </button>
                    </div>

                    <div className="detail-scroll">
                        <div className="node-heading">
                            <div
                                className="node-symbol"
                                style={{
                                    background: nodeColor(selectedNode.branch)
                                }}
                            >
                                {selectedNode.type === 'special'
                                    ? '✦'
                                    : selectedNode.type === 'branch'
                                        ? '⌘'
                                        : '●'
                                }
                            </div>

                            <div>
                                <h2>{selectedNode.label}</h2>

                                <span
                                    className="tag"
                                    style={{
                                        color: nodeColor(selectedNode.branch),
                                        borderColor:
                                            nodeColor(selectedNode.branch) + '55'
                                    }}
                                >
                                    {getBranch(selectedNode.branch)?.name || 'Core'}
                                </span>
                            </div>
                        </div>

                        <p className="node-description">
                            {selectedNode.desc}
                        </p>

                        <button
                            className={`save-button ${savedIds.includes(selectedNode.id)
                                    ? 'is-saved'
                                    : ''
                                }`}
                            onClick={() => saveSkill(selectedNode.id)}
                        >
                            <Star
                                size={15}
                                fill={
                                    savedIds.includes(selectedNode.id)
                                        ? 'currentColor'
                                        : 'none'
                                }
                            />

                            {savedIds.includes(selectedNode.id)
                                ? 'Saved · Remove from list'
                                : 'Save to learning list'
                            }
                        </button>

                        <div className="detail-section">
                            <div className="section-title">
                                <BookOpen size={15} />
                                LEARN THIS
                            </div>

                            {selectedNode.resources?.length ? (
                                selectedNode.resources.map((resource, index) => (
                                    <a
                                        className="resource"
                                        key={index}
                                        href={resource.url}
                                        target="_blank"
                                        rel="noreferrer"
                                    >
                                        <div className="resource-type">
                                            {resource.type}
                                        </div>

                                        <div className="resource-title">
                                            {resource.title}
                                        </div>

                                        <div className="resource-link">
                                            Open resource
                                            <ArrowUpRight size={13} />
                                        </div>
                                    </a>
                                ))
                            ) : (
                                <p className="muted">
                                    Resources are being added.
                                </p>
                            )}
                        </div>

                        <div className="detail-section">
                            <div className="section-title">
                                <GitBranch size={15} />
                                CONNECTED CONCEPTS

                                <span className="count-badge">
                                    {connected.length}
                                </span>
                            </div>

                            <div className="connected-list">
                                {connected.slice(0, 12).map((node) => (
                                    <button
                                        key={node.id}
                                        onClick={() => focusNode(node.id)}
                                    >
                                        <span
                                            className="branch-dot"
                                            style={{
                                                background: nodeColor(node.branch)
                                            }}
                                        />

                                        <span>{node.label}</span>
                                        <ChevronRight size={13} />
                                    </button>
                                ))}

                                {connected.length === 0 && (
                                    <p className="muted">
                                        No connected concepts.
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="detail-section">
                            <div className="section-title">
                                <Lightbulb size={15} />
                                HOW TO USE THIS
                            </div>

                            <div className="tip-box">
                                Explore nearby concepts, notice
                                what overlaps, and build your own
                                learning route. The best path is
                                the one you stay curious about.
                            </div>
                        </div>
                    </div>
                </aside>

            </div>

            {/* ACCOUNT / WELCOME */}

            {showAuth && (
                <div className="auth-overlay">
                    <div
                        className="auth-card"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Account"
                    >
                        <div className="auth-brand">
                            <div className="brand-mark">
                                <Network size={18} />
                            </div>

                            <span>
                                skill
                                <span className="brand-accent">tree</span>
                            </span>
                        </div>

                        {authMode === 'account' ? (
                            <>
                                <h2>Your account</h2>

                                <p className="auth-sub">
                                    <UserRound size={14} />{' '}
                                    {authUser?.email || 'Guest mode'}
                                </p>

                                <button className="auth-primary" onClick={signOut}>
                                    <LogOut size={15} />
                                    Sign out
                                </button>

                                <button
                                    className="auth-secondary"
                                    onClick={() => setAuthMode('welcome')}
                                >
                                    Back
                                </button>
                            </>
                        ) : authMode === 'welcome' ? (
                            <>
                                <h1>Explore your skills.</h1>

                                <p className="auth-sub">
                                    Map your interests, discover pathways, and
                                    build your own learning journey.
                                </p>

                                <button
                                    className="auth-primary"
                                    onClick={() => openAuth('login')}
                                >
                                    Log in
                                </button>

                                <button
                                    className="auth-secondary"
                                    onClick={() => openAuth('signup')}
                                >
                                    Create an account
                                </button>

                                <button className="auth-guest" onClick={enterGuest}>
                                    Continue as guest
                                </button>

                                <p className="auth-small">
                                    Guest progress is stored on this device/browser.
                                    Account progress is currently also local to this
                                    browser; cloud syncing will need a separate setup.
                                </p>
                            </>
                        ) : (
                            <>
                                <h2>
                                    {authMode === 'signup'
                                        ? 'Create your account'
                                        : 'Welcome back'}
                                </h2>

                                <p className="auth-sub">
                                    {authMode === 'signup'
                                        ? 'Sign up with your email and a password.'
                                        : 'Log in to your Skilltree account.'}
                                </p>

                                <form onSubmit={submitAuth} className="auth-form">
                                    <label htmlFor="auth-email">Email</label>
                                    <input
                                        id="auth-email"
                                        type="email"
                                        autoComplete="email"
                                        required
                                        value={authEmail}
                                        onChange={(event) => setAuthEmail(event.target.value)}
                                        placeholder="you@example.com"
                                    />

                                    <label htmlFor="auth-password">Password</label>
                                    <input
                                        id="auth-password"
                                        type="password"
                                        autoComplete={
                                            authMode === 'signup'
                                                ? 'new-password'
                                                : 'current-password'
                                        }
                                        minLength={6}
                                        required
                                        value={authPassword}
                                        onChange={(event) => setAuthPassword(event.target.value)}
                                        placeholder="At least 6 characters"
                                    />

                                    <button className="auth-primary" disabled={authBusy}>
                                        {authBusy
                                            ? 'Please wait…'
                                            : authMode === 'signup'
                                                ? 'Create account'
                                                : 'Log in'}
                                    </button>
                                </form>

                                {authMessage && (
                                    <div className="auth-message">{authMessage}</div>
                                )}

                                <button
                                    className="auth-secondary"
                                    onClick={() =>
                                        openAuth(authMode === 'signup' ? 'login' : 'signup')
                                    }
                                >
                                    {authMode === 'signup'
                                        ? 'Already have an account? Log in'
                                        : 'New here? Create account'}
                                </button>

                                <button
                                    className="auth-guest"
                                    onClick={() => setAuthMode('welcome')}
                                >
                                    Back
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* SETTINGS */}

            {showSettings && (
                <div
                    className="settings-overlay"
                    onClick={() => setShowSettings(false)}
                >
                    <div
                        className="settings-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="settings-title"
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className="settings-header">
                            <div>
                                <div className="eyebrow">PERSONALIZE YOUR SPACE</div>
                                <h2 id="settings-title">Appearance settings</h2>
                            </div>

                            <button
                                className="close-panel"
                                onClick={() => setShowSettings(false)}
                                aria-label="Close settings"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="setting-section">
                            <label>Theme</label>

                            <div className="setting-choice-row">
                                <button
                                    className={settings.theme === 'dark' ? 'chosen' : ''}
                                    onClick={() => updateSetting('theme', 'dark')}
                                    aria-pressed={settings.theme === 'dark'}
                                >
                                    <Moon size={15} />
                                    Dark
                                </button>

                                <button
                                    className={settings.theme === 'light' ? 'chosen' : ''}
                                    onClick={() => updateSetting('theme', 'light')}
                                    aria-pressed={settings.theme === 'light'}
                                >
                                    <Sun size={15} />
                                    Light
                                </button>
                            </div>
                        </div>

                        <div className="setting-section">
                            <label>Interface layout</label>

                            <div className="setting-choice-row">
                                {[
                                    { id: 'current', name: 'Current', icon: Layers },
                                    { id: 'classic', name: 'Classic', icon: FolderKanban }
                                ].map(({ id, name, icon: Icon }) => (
                                    <button
                                        key={id}
                                        className={settings.ui === id ? 'chosen' : ''}
                                        onClick={() => updateSetting('ui', id)}
                                        aria-pressed={settings.ui === id}
                                    >
                                        <Icon size={16} />
                                        {name}
                                    </button>
                                ))}
                            </div>

                            <p className="setting-note">
                                Switch between the current compact style and the
                                classic, more card-based look.
                            </p>
                        </div>

                        <div className="setting-section">
                            <label>Skill map structure</label>

                            <div className="setting-choice-row graph-form-row">
                                {LAYOUTS.map(({ id, name, icon: Icon }) => (
                                    <button
                                        key={id}
                                        className={settings.layout === id ? 'chosen' : ''}
                                        onClick={() => {
                                            updateSetting('layout', id);
                                            setView('map');
                                        }}
                                        aria-pressed={settings.layout === id}
                                    >
                                        <Icon size={16} />
                                        {name}
                                    </button>
                                ))}
                            </div>

                            <p className="setting-note">
                                Change how the entire knowledge map is arranged.
                            </p>
                        </div>

                        <div className="setting-section">
                            <label>Accent color</label>

                            <div className="accent-options">
                                {Object.entries(ACCENTS).map(([key, accent]) => (
                                    <button
                                        key={key}
                                        className={settings.accent === key ? 'selected' : ''}
                                        style={{ background: accent.color }}
                                        onClick={() => updateSetting('accent', key)}
                                        title={accent.name}
                                        aria-label={`${accent.name} accent`}
                                        aria-pressed={settings.accent === key}
                                    />
                                ))}
                            </div>
                        </div>

                        <div className="settings-actions">
                            <span className="setting-note">
                                Saved in this browser.
                            </span>

                            <button
                                className="small-btn"
                                onClick={resetSettings}
                            >
                                Reset to default
                            </button>
                        </div>

                        <button
                            className="settings-done"
                            onClick={() => setShowSettings(false)}
                        >
                            Done
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

createRoot(
    document.getElementById('root')
).render(<App />);
