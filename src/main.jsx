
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
    X
} from 'lucide-react';

import { branches, nodes, edges, specialPaths } from './data';
import './style.css';

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 20;
const ZOOM_STEP = 1.6;

const getIsMobile = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(max-width: 690px)').matches;

const nodeColor = (id) =>
    branches.find((branch) => branch.id === id)?.color || '#63d7bd';

const getBranch = (id) =>
    branches.find((branch) => branch.id === id);

const getNode = (id) =>
    nodes.find((node) => node.id === id);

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
        try {
            return JSON.parse(
                localStorage.getItem('skilltree-saved') || '[]'
            );
        } catch {
            return [];
        }
    });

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

            style: [
                {
                    selector: 'node',
                    style: {
                        label: 'data(label)',
                        'font-size': 9,
                        'font-family': 'Inter, sans-serif',
                        color: '#a9b8c9',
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
                        color: '#fff',
                        'text-max-width': 100,
                        'text-margin-y': 9,
                        'border-width': 2,
                        'border-color': '#a4e9db'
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
                        color: '#dce8f4',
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
                        'border-color': '#fff',
                        'font-size': 10,
                        'font-weight': 700
                    }
                },
                {
                    selector: 'node:selected',
                    style: {
                        'border-width': 3,
                        'border-color': '#effffb',
                        width: 25,
                        height: 25,
                        color: '#fff',
                        'font-size': 11,
                        'font-weight': 700
                    }
                },
                {
                    selector: 'edge',
                    style: {
                        width: 1,
                        'line-color': '#23364b',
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
                        'border-color': '#e7fff8',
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
            ],

            layout: {
                name: 'cose',
                animate: true,
                animationDuration: 1000,
                fit: true,
                padding: 65,
                nodeRepulsion: 7500,
                idealEdgeLength: 95,
                edgeElasticity: 120,
                gravity: 0.24,
                randomize: true
            }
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
    }, [showSidebar, showDetail, isMobile]);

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
        setSavedIds((previous) => {
            const next = previous.includes(id)
                ? previous.filter((savedId) => savedId !== id)
                : [...previous, id];

            localStorage.setItem(
                'skilltree-saved',
                JSON.stringify(next)
            );

            return next;
        });
    };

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

                <input
                    id="skill-search"
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Search concepts, skills, specializations..."
                    autoComplete="off"
                />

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
                        className="icon-btn"
                        title="Explore pathways"
                        onClick={() =>
                            setView(view === 'paths' ? 'map' : 'paths')
                        }
                    >
                        <Compass size={17} />
                    </button>

                    <div className="avatar">S</div>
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
                            className={`nav-item ${view === 'paths' ? 'active' : ''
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

                    {view === 'map' && (
                        <div className="graph-area">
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
                    )}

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
                                        onClick={() => runPath(path)}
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

                                        <div className="path-footer">
                                            Explore path
                                            <ArrowUpRight size={14} />
                                        </div>
                                    </button>
                                ))}
                            </div>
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
                                    Currently saved in this browser.
                                </p>
                            </div>

                            {savedIds.length > 0 ? (
                                <div className="saved-grid">
                                    {savedIds.map((id) => {
                                        const node = getNode(id);
                                        if (!node) return null;

                                        return (
                                            <button
                                                className="saved-item"
                                                key={id}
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
        </div>
    );
}

createRoot(
    document.getElementById('root')
).render(<App />);
