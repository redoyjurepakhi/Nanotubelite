import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Settings, 
  Play, 
  Search, 
  Mic,
  RefreshCw,
  Trash2,
  History,
  AlertTriangle,
  ArrowLeft,
  Share2,
  ThumbsUp,
  MessageSquare,
  User,
  Plus
} from "lucide-react";
import { GoogleGenAI } from "@google/genai";

// YouTube Video Type
interface Video {
  id: string;
  title: string;
  channel: string;
  views: string;
  time: string;
  thumbnail: string;
  duration: string;
}

interface HistoryItem {
  video: Video;
  progress: number; // seconds
  duration: number; // total seconds (if known)
  watchedAt: number;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<"home" | "profile">("home");
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [apiKeys, setApiKeys] = useState<string>(() => localStorage.getItem("nanotube_api_keys") || "");
  const [region, setRegion] = useState<string>(() => localStorage.getItem("nanotube_region") || "US");
  const [selectedVideo, setSelectedVideo] = useState<Video | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [dataSaver, setDataSaver] = useState(true);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>(() => {
    const saved = localStorage.getItem("nanotube_history");
    return saved ? JSON.parse(saved) : [];
  });
  const mainRef = React.useRef<HTMLElement>(null);

  // Sync history to localStorage
  useEffect(() => {
    localStorage.setItem("nanotube_history", JSON.stringify(history));
  }, [history]);

  // Persistence logic
  const saveSettings = () => {
    localStorage.setItem("nanotube_api_keys", apiKeys);
    localStorage.setItem("nanotube_region", region);
    alert("Settings saved successfully!");
  };

  // Clear search and return home
  const goHome = () => {
    setSearchQuery("");
    setSuggestions([]);
    setShowSuggestions(false);
    setActiveTab("home");
    // Only re-fetch if we are already on home to refresh trending
    if (activeTab === "home") {
      fetchVideos("");
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      if (document.fullscreenElement && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        try {
          const orientation = screen.orientation as any;
          if (orientation && orientation.lock) {
            orientation.lock("landscape").catch(() => {});
          }
        } catch (e) {
          console.warn("Orientation lock failed", e);
        }
      } else {
        try {
          const orientation = screen.orientation as any;
          if (orientation && orientation.unlock) {
            orientation.unlock();
          }
        } catch (e) {}
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  // Fetch Suggestions
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        // Using a public endpoint for search suggestions
        const res = await fetch(`https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&q=${encodeURIComponent(searchQuery)}`);
        // Note: This returns a non-standard JSONP-like string [ "query", ["s1", "s2", ...], ... ]
        // We might need to handle CORS. If CORS fails, we fallback to a simple local logic or Gemini.
        if (res.ok) {
          const text = await res.text();
          const match = text.match(/\["([^"]+)",\[([^\]]+)\]/);
          if (match && match[2]) {
             const items = match[2].split(",").map(s => s.replace(/"/g, "").trim()).slice(0, 5);
             setSuggestions(items);
          }
        }
      } catch (e) {
        console.warn("Suggestions fetch failed - possibly CORS");
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch Videos using multiple strategies
  const fetchVideos = async (query?: string, isAppend = false) => {
    if (isAppend) setLoadingMore(true);
    else setLoading(true);

    const getApiKey = () => {
      const keys = apiKeys.split(",").map(k => k.trim()).filter(k => k);
      return keys.length > 0 ? keys[Math.floor(Math.random() * keys.length)] : null;
    };

    const apiKey = getApiKey();

    const transformYoutube = (item: any): Video => {
      const id = item.id?.videoId || item.id;
      const snippet = item.snippet;
      return {
        id,
        title: snippet.title,
        channel: snippet.channelTitle,
        views: item.statistics ? `${(parseInt(item.statistics.viewCount) / 1000000).toFixed(1)}M views` : "Live",
        time: snippet.publishedAt ? new Date(snippet.publishedAt).toLocaleDateString() : "Recently",
        thumbnail: `https://img.youtube.com/vi/${id}/mqdefault.jpg`,
        duration: item.contentDetails?.duration?.replace('PT', '').toLowerCase() || "10:00"
      };
    };

    const transformPiped = (item: any): Video => ({
      id: item.url.split("v=")[1],
      title: item.title,
      channel: item.uploaderName,
      views: item.views ? `${(item.views / 1000000).toFixed(1)}M` : "Live",
      time: item.uploadedDate || "Recently",
      thumbnail: item.thumbnail,
      duration: item.duration ? Math.floor(item.duration / 60) + ":" + (item.duration % 60).toString().padStart(2, '0') : "00:00"
    });

    try {
      let results: Video[] = [];

      // 1. Try YouTube API if key is present
      if (apiKey) {
        console.log("Using YouTube API...");
        const url = query 
          ? `https://www.googleapis.com/youtube/v3/search?part=snippet&maxResults=12&q=${encodeURIComponent(query)}&type=video&key=${apiKey}&regionCode=${region}`
          : `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&chart=mostPopular&maxResults=12&regionCode=${region}&key=${apiKey}`;
        
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          results = data.items.map(transformYoutube);
        }
      }

      // 2. Try Piped API as alternative (No key needed)
      if (results.length === 0) {
        console.log("Using Piped API (Alternative)...");
        const url = query
          ? `https://pipedapi.kavin.rocks/search?q=${encodeURIComponent(query)}&filter=videos`
          : `https://pipedapi.kavin.rocks/trending?region=${region}`;
        
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          const items = Array.isArray(data) ? data : (data.relatedStreams || []);
          results = items.map(transformPiped).filter((v: Video) => v.id);
        }
      }

      // 3. Last Resort: Gemini Simulation
      if (results.length === 0) {
        console.log("Using Gemini Fallback...");
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
        const prompt = `Provide a JSON array of 12 distinct, PUBLIC, AND EMBEDDABLE YouTube video IDs ${query ? `related to "${query}"` : `that are trending in ${region} right now`}. 
        Each object MUST have: id (ACTUAL working video ID), title, channel, views, time, duration. Return ONLY the JSON array.`;
        
        const response = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [{ parts: [{ text: prompt }] }],
        });
        
        const text = response.text;
        const cleanedText = text.replace(/```json|```/g, "").trim();
        results = JSON.parse(cleanedText).map((v: any) => ({
          ...v,
          thumbnail: `https://img.youtube.com/vi/${v.id}/mqdefault.jpg`
        }));
      }

      if (isAppend) {
        setVideos(prev => [...prev, ...results]);
      } else {
        setVideos(results);
      }
    } catch (error) {
      console.error("All fetch strategies failed", error);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (activeTab === "home") {
      fetchVideos();
    }
  }, [activeTab, apiKeys]);

  // Infinite Scroll Observer
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !loading && !loadingMore && videos.length > 0 && activeTab === "home") {
          fetchVideos(searchQuery, true);
        }
      },
      { threshold: 1.0 }
    );

    const loaderElement = document.getElementById("scroll-trigger");
    if (loaderElement) observer.observe(loaderElement);

    return () => observer.disconnect();
  }, [loading, loadingMore, videos.length, activeTab, searchQuery]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      fetchVideos(searchQuery);
      setIsSearchOpen(false);
      // Save search term to suggestions mock history if needed, 
      // but the real ones come from the API.
    }
  };

  const addToHistory = (video: Video, progress: number = 0) => {
    setHistory(prev => {
      const filtered = prev.filter(h => h.video.id !== video.id);
      const newItem: HistoryItem = {
        video,
        progress,
        duration: parseDuration(video.duration),
        watchedAt: Date.now()
      };
      return [newItem, ...filtered].slice(0, 50); // Keep last 50
    });
  };

  const parseDuration = (dur: string) => {
    const parts = dur.split(":").map(Number);
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return 0;
  };

  const getWatchProgress = (id: string) => {
    const item = history.find(h => h.video.id === id);
    return item ? item.progress : 0;
  };

  if (isSearchOpen) {
    return (
      <SearchOverlay 
        query={searchQuery}
        setQuery={setSearchQuery}
        suggestions={suggestions}
        history={history.map(h => h.video.title).slice(0, 10)}
        onSearch={(q) => {
          setSearchQuery(q);
          fetchVideos(q);
          setIsSearchOpen(false);
        }}
        onClose={() => setIsSearchOpen(false)}
      />
    );
  }

  if (selectedVideo) {
    return (
      <PlayerView 
        video={selectedVideo} 
        onClose={() => setSelectedVideo(null)} 
        related={videos.filter(v => v.id !== selectedVideo.id)}
        initialTime={getWatchProgress(selectedVideo.id)}
        onProgress={(t) => addToHistory(selectedVideo, t)}
      />
    );
  }

  return (
    <div className="h-screen bg-bg-dark text-text-primary font-sans selection:bg-brand-red/30 flex flex-col overflow-hidden">
      {/* HEADER */}
      <header className="flex items-center justify-between px-6 md:px-8 py-4 bg-[#0A0A0A] border-b border-border-dark shrink-0 z-[60] backdrop-blur-md bg-opacity-80">
        <div className="flex items-center gap-3 cursor-pointer group" onClick={goHome}>
          <div className="w-9 h-9 bg-brand-red rounded-xl flex items-center justify-center shadow-[0_0_15px_rgba(255,0,0,0.3)] group-hover:scale-110 transition-transform">
            <Play className="w-5 h-5 fill-white text-white" />
          </div>
          <h1 className="text-lg font-extrabold tracking-tight text-white leading-none">
            NanoTube<span className="text-brand-red text-[10px] ml-1 opacity-80 uppercase tracking-tighter">Lite</span>
          </h1>
        </div>

        <div className="flex-1 flex justify-center px-4 max-w-2xl relative">
          <div 
            onClick={() => setIsSearchOpen(true)}
            className="w-full flex items-center bg-[#121212] border border-[#303030] rounded-full px-4 py-2 cursor-text group"
          >
            <span className="text-[14px] text-white/40 font-normal flex-1">Search</span>
            <Search className="w-5 h-5 text-white/70" />
          </div>
        </div>

        <div className="flex items-center gap-3">
           <button 
             onClick={() => setIsSearchOpen(true)}
             className="md:hidden p-2 text-white/40 hover:text-brand-red transition-colors"
           >
             <Search className="w-5 h-5" />
           </button>
           <div className={`w-2 h-2 rounded-full ${apiKeys.trim() ? "bg-green-500 shadow-[0_0_8px_#22c55e]" : "bg-red-500 shadow-[0_0_8px_#ef4444]"} animate-pulse`} />
        </div>
      </header>

      <main 
        ref={mainRef}
        className="flex-1 overflow-y-auto w-full max-w-7xl mx-auto p-6 md:p-8 custom-scrollbar relative"
      >
        {/* PULL TO REFRESH INDICATOR */}
        <motion.div 
          className="absolute top-0 left-0 right-0 flex justify-center py-4 pointer-events-none z-50"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: loading ? 1 : 0, y: loading ? 0 : -20 }}
        >
          <div className="bg-brand-red p-2 rounded-full shadow-lg">
            <RefreshCw className="w-5 h-5 text-white animate-spin" />
          </div>
        </motion.div>

        <AnimatePresence mode="wait">
          {activeTab === "home" ? (
            <motion.div 
              key="home"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="space-y-8"
            >
              {!apiKeys.trim() ? (
                <div className="flex flex-col items-center justify-center py-32 text-center space-y-6">
                  <div className="p-8 bg-red-400/10 rounded-full border border-red-500/20 shadow-2xl shadow-red-500/5">
                    <AlertTriangle className="w-16 h-16 text-red-500" />
                  </div>
                  <div className="space-y-3">
                    <h2 className="text-3xl font-black italic tracking-tighter">API REQUIRED</h2>
                    <p className="text-white/40 max-w-sm mx-auto text-sm leading-relaxed font-medium">
                      NanoTube requires a YouTube Data API v3 key to safely fetch content without exhausting regional quotas.
                    </p>
                  </div>
                  <button 
                    onClick={() => setActiveTab("profile")}
                    className="bg-white text-black px-10 py-4 rounded-full font-black text-xs uppercase tracking-widest hover:bg-brand-red hover:text-white transition-all shadow-xl shadow-brand-red/5 active:scale-95"
                  >
                    Configure Keys
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-8">
                    {loading && videos.length === 0 ? (
                      Array(12).fill(0).map((_, i) => (
                        <div key={i} className="bg-card-dark rounded-xl aspect-video animate-pulse border border-white/5" />
                      ))
                    ) : (
                      videos.map((v) => (
                        <VideoCard key={`${v.id}-${v.title}`} video={v} onClick={() => setSelectedVideo(v)} />
                      ))
                    )}
                  </div>
                  
                  {/* SCROLL TRIGGER FOR INFINITE SCROLL */}
                  <div id="scroll-trigger" className="h-20 flex items-center justify-center py-10">
                    {loadingMore && (
                      <RefreshCw className="w-6 h-6 text-brand-red animate-spin" />
                    )}
                  </div>
                </>
              )}
            </motion.div>
          ) : (
            <motion.div 
              key="profile"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-4xl mx-auto space-y-12 pb-24"
            >
              {/* PROFILE HEADER */}
              <div className="flex items-center gap-6 p-8 bg-card-dark rounded-[2.5rem] border border-border-dark shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-5">
                   <User className="w-32 h-32" />
                </div>
                <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-brand-red to-orange-500 flex items-center justify-center shadow-2xl border-4 border-white/10 shrink-0">
                  <User className="w-12 h-12 text-white" />
                </div>
                <div>
                  <h2 className="text-3xl font-black italic tracking-tighter">Elite Agent</h2>
                  <p className="text-[10px] text-white/30 uppercase tracking-[0.3em] font-black mt-1">Status: Verified NanoTube User</p>
                </div>
              </div>

              {/* HISTORY SECTION */}
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-brand-red/10 flex items-center justify-center">
                       <History className="w-4 h-4 text-brand-red" />
                    </div>
                    <h2 className="text-xs font-black uppercase tracking-[0.3em] text-white/40 italic">Watch History</h2>
                  </div>
                  {history.length > 0 && (
                    <button 
                      onClick={() => setHistory([])} 
                      className="text-[10px] text-white/20 uppercase font-black hover:text-brand-red transition-colors flex items-center gap-2"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear All
                    </button>
                  )}
                </div>

                {history.length > 0 ? (
                  <div className="flex gap-4 overflow-x-auto pb-4 custom-scrollbar snap-x">
                    {history.map((h) => (
                      <HistoryCard 
                        key={h.video.id} 
                        item={h} 
                        onClick={() => setSelectedVideo(h.video)} 
                      />
                    ))}
                  </div>
                ) : (
                  <div className="p-12 text-center bg-white/5 rounded-3xl border border-dashed border-white/10">
                    <p className="text-xs text-white/20 font-black uppercase tracking-widest italic">No history found. Start exploring!</p>
                  </div>
                )}
              </div>

              {/* SETTINGS SECTION */}
              <div className="space-y-6">
                <div className="flex items-center gap-4">
                  <div className="w-8 h-8 rounded-lg bg-brand-red/10 flex items-center justify-center">
                    <Settings className="w-4 h-4 text-brand-red" />
                  </div>
                  <h2 className="text-xs font-black uppercase tracking-[0.3em] text-white/40 italic">System Settings</h2>
                </div>

                <div className="space-y-6">
                  <div className="bg-card-dark rounded-3xl border border-border-dark p-6 space-y-4 shadow-2xl relative overflow-hidden">
                    <div className="flex items-center justify-between relative z-10">
                      <h3 className="text-xs font-black uppercase tracking-widest text-white/30 italic">Configuration</h3>
                      <button 
                        onClick={saveSettings}
                        className="px-4 py-1.5 bg-brand-red/20 text-brand-red rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-brand-red hover:text-white transition-all border border-brand-red/20"
                      >
                        Apply Changes
                      </button>
                    </div>

                    <div className="space-y-4 relative z-10">
                      <div>
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-2 block">YouTube API Pool</label>
                        <textarea 
                          value={apiKeys}
                          onChange={(e) => setApiKeys(e.target.value)}
                          className="w-full h-24 bg-[#050505] border border-border-dark rounded-xl p-4 text-[10px] font-mono focus:outline-none focus:border-brand-red/50 transition-all text-white/60"
                          placeholder="Enter API keys separated by commas..."
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-2 block">Content Region</label>
                        <select 
                          value={region}
                          onChange={(e) => setRegion(e.target.value)}
                          className="w-full bg-[#050505] border border-border-dark rounded-xl p-3 text-xs font-bold text-white/60 focus:outline-none focus:border-brand-red/50 transition-all appearance-none cursor-pointer"
                        >
                          <option value="BD">Bangladesh (BD)</option>
                          <option value="IN">India (IN)</option>
                          <option value="US">United States (US)</option>
                          <option value="PK">Pakistan (PK)</option>
                          <option value="GB">United Kingdom (UK)</option>
                          <option value="CA">Canada (CA)</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 relative z-10">
                      <div className={`w-1.5 h-1.5 rounded-full ${apiKeys.trim() ? "bg-green-500" : "bg-white/10"}`} />
                      <p className="text-[10px] text-white/20 uppercase tracking-widest font-bold italic">Status: {apiKeys.trim() ? "Ready" : "Standby"}</p>
                    </div>
                  </div>

                  <div className="bg-card-dark rounded-3xl border border-border-dark p-6 space-y-4 shadow-xl">
                     <h3 className="text-xs font-black uppercase tracking-widest text-white/30 italic">Efficiency Toggles</h3>
                     <div className="space-y-3">
                       <Toggle 
                          label="Data Saver Mode" 
                          desc="Limit stream resolution to 360p" 
                          active={dataSaver} 
                          onToggle={() => setDataSaver(!dataSaver)} 
                        />
                        <Toggle label="Aggressive Caching" desc="Store metadata for offline use" active={true} />
                     </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <ActionButton icon={<RefreshCw className="w-4 h-4" />} label="Flush Metadata" />
                    <ActionButton icon={<Trash2 className="w-4 h-4" />} label="Clear Image Cache" red />
                    <ActionButton icon={<History className="w-4 h-4" />} label="Factory Reset" />
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <nav className="h-20 bg-card-dark border-t border-border-dark flex items-center justify-center gap-16 md:gap-32 z-50 backdrop-blur-md shrink-0">
        <NavButton 
          icon={<Play className="w-6 h-6" />} 
          label="Home" 
          active={activeTab === "home"} 
          onClick={goHome} 
        />
        <NavButton 
          icon={<User className="w-6 h-6" />} 
          label="Profile" 
          active={activeTab === "profile"} 
          onClick={() => setActiveTab("profile")} 
        />
      </nav>
    </div>
  );
}

const PlayerView: React.FC<{ video: Video, onClose: () => void, related: Video[], initialTime?: number, onProgress?: (t: number) => void }> = ({ video, onClose, related, initialTime, onProgress }) => {
  const [isLiked, setIsLiked] = useState(false);
  const playerRef = React.useRef<any>(null);

  useEffect(() => {
    // Load YouTube IFrame API
    if (!(window as any).YT) {
      const tag = document.createElement('script');
      tag.src = "https://www.youtube.com/iframe_api";
      const firstScriptTag = document.getElementsByTagName('script')[0];
      firstScriptTag.parentNode?.insertBefore(tag, firstScriptTag);
    }

    let interval: any;

    const onPlayerReady = (event: any) => {
      if (initialTime) {
        event.target.seekTo(initialTime, true);
      }
      interval = setInterval(() => {
        if (event.target.getCurrentTime) {
          onProgress?.(Math.floor(event.target.getCurrentTime()));
        }
      }, 5000);
    };

    (window as any).onYouTubeIframeAPIReady = () => {
      playerRef.current = new (window as any).YT.Player(`player-${video.id}`, {
        events: {
          'onReady': onPlayerReady
        }
      });
    };

    if ((window as any).YT && (window as any).YT.Player) {
      playerRef.current = new (window as any).YT.Player(`player-${video.id}`, {
        events: {
          'onReady': onPlayerReady
        }
      });
    }

    return () => {
      if (interval) clearInterval(interval);
    };
  }, [video.id]);

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 bg-[#050505] z-[100] flex flex-col overflow-y-auto"
    >
      <div className="max-w-[1400px] mx-auto w-full p-4 lg:p-8 space-y-8">
        <button 
          onClick={onClose}
          className="flex items-center gap-3 text-white/30 hover:text-brand-red transition-all font-black text-[10px] uppercase tracking-[0.2em] italic group"
        >
          <div className="p-2 bg-white/5 rounded-full group-hover:bg-brand-red/10 transition-colors">
            <ArrowLeft className="w-4 h-4" />
          </div>
          Return to Feed
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* PLAYER SECTION */}
          <div className="lg:col-span-8 space-y-8">
            <div className="aspect-video bg-black rounded-[2rem] overflow-hidden border border-white/5 shadow-[0_32px_64px_-12px_rgba(0,0,0,0.8)] relative group">
              <iframe 
                id={`player-${video.id}`}
                width="100%" 
                height="100%" 
                src={`https://www.youtube-nocookie.com/embed/${video.id}?enablejsapi=1&autoplay=1&modestbranding=1&rel=0&iv_load_policy=3&showinfo=0&start=${initialTime || 0}`} 
                title={video.title}
                frameBorder="0" 
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" 
                allowFullScreen
                className="w-full h-full"
              />
            </div>
            
            <div className="space-y-6 bg-card-dark rounded-[2.5rem] border border-border-dark p-8 shadow-2xl">
              <div className="space-y-2">
                 <h1 className="text-2xl font-black tracking-tighter leading-tight">{video.title}</h1>
                 <div className="flex items-center gap-2 text-[11px] font-mono text-white/20 uppercase tracking-widest">
                   <span>{video.views}</span>
                   <span className="w-1 h-1 rounded-full bg-white/10" />
                   <span>{video.time}</span>
                 </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-6 pt-6 border-t border-white/5">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-brand-red flex items-center justify-center font-black text-white text-lg shadow-lg shadow-brand-red/20">
                    {video.channel[0]}
                  </div>
                  <div>
                    <h3 className="font-black text-sm tracking-tight text-white">{video.channel}</h3>
                    <p className="text-[10px] text-white/30 font-bold uppercase tracking-widest">Verified Channel</p>
                  </div>
                  <button className="ml-4 bg-white text-black px-6 py-2.5 rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-brand-red hover:text-white transition-all transform active:scale-95">
                    Subscribe
                  </button>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => setIsLiked(!isLiked)}
                    className={`flex items-center gap-2 px-5 py-3 rounded-2xl text-[10px] uppercase font-black border transition-all ${isLiked ? "bg-brand-red text-white border-brand-red shadow-lg shadow-brand-red/20" : "bg-white/5 border-white/5 text-white/40 hover:bg-white/10"}`}
                  >
                    <ThumbsUp className={`w-4 h-4 ${isLiked ? "fill-white" : ""}`} /> Like
                  </button>
                  <button className="flex items-center gap-2 px-5 py-3 rounded-2xl text-[10px] uppercase font-black bg-white/5 border border-white/5 text-white/40 hover:bg-white/10 transition-all">
                    <Share2 className="w-4 h-4" /> Share
                  </button>
                </div>
              </div>

              <div className="p-6 bg-[#050505] rounded-3xl border border-white/5">
                <p className="text-xs text-white/40 leading-relaxed font-medium">
                  Enjoy seamless playback on NanoTube Lite. Your progress is automatically saved to local storage for "Continue Watching".
                </p>
              </div>
            </div>
          </div>

          {/* RELATED VIDEOS SECTION */}
          <div className="lg:col-span-4 space-y-6">
            <h2 className="text-[10px] font-black tracking-[0.3em] uppercase text-white/20 italic mb-4">Related Content</h2>
            <div className="space-y-3">
              {related.map(v => (
                <motion.div 
                  key={v.id} 
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex gap-3 cursor-pointer group active:bg-white/5 p-1 rounded-lg"
                  onClick={() => { 
                    window.scrollTo({ top: 0, behavior: "smooth" }); 
                  }}
                >
                  <div className="w-40 h-24 bg-[#151515] rounded-xl relative shrink-0 overflow-hidden shadow-md">
                    <SafeImage src={v.thumbnail} className="w-full h-full object-cover" alt="" />
                    <span className="absolute bottom-1 right-1 bg-black/80 text-[9px] px-1 py-0.5 rounded-md font-bold">{v.duration}</span>
                  </div>
                  <div className="min-w-0 flex flex-col pt-0.5">
                    <h3 className="text-[13px] font-bold line-clamp-2 leading-tight text-white/90 group-hover:text-brand-red transition-colors">{v.title}</h3>
                    <p className="text-[11px] text-white/40 mt-1 hover:text-white transition-colors">{v.channel}</p>
                    <p className="text-[10px] text-white/30 mt-0.5">{v.views} • {v.time}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

const SearchOverlay: React.FC<{ 
  query: string, 
  setQuery: (q: string) => void, 
  suggestions: string[], 
  history: string[],
  onSearch: (q: string) => void, 
  onClose: () => void 
}> = ({ query, setQuery, suggestions, history, onSearch, onClose }) => {
  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-[#0F0F0F] z-[200] flex flex-col"
    >
      <div className="flex items-center gap-2 p-3 border-b border-white/5">
        <button 
          onClick={onClose}
          className="p-2 text-white/70 active:bg-white/10 rounded-full transition-colors"
        >
          <ArrowLeft className="w-6 h-6" />
        </button>
        <div className="flex-1 flex items-center bg-[#212121] rounded-full px-4 overflow-hidden focus-within:ring-1 focus-within:ring-brand-red/50">
          <input 
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onSearch(query)}
            placeholder="Search YouTube"
            className="flex-1 py-2 text-[16px] text-white placeholder-white/40 bg-transparent focus:outline-none"
          />
          {query && (
            <button onClick={() => setQuery("")} className="p-1 text-white/40 hover:text-white">
              <Plus className="w-5 h-5 rotate-45" />
            </button>
          )}
        </div>
        <button className="p-2.5 bg-[#212121] rounded-full text-white/70 active:bg-white/10">
          <Mic className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {(query ? suggestions : history).map((s, idx) => (
          <button
            key={idx}
            onClick={() => onSearch(s)}
            className="w-full flex items-center gap-4 px-4 py-3 hover:bg-white/5 text-left border-b border-white/5 last:border-0"
          >
            {query ? <Search className="w-5 h-5 text-white/40" /> : <History className="w-5 h-5 text-white/40" />}
            <span className="flex-1 text-[15px] text-white/80 font-medium truncate">{s}</span>
            <div 
              className="p-2 -mr-2 opacity-40"
              onClick={(e) => {
                e.stopPropagation();
                setQuery(s);
              }}
            >
              <ArrowLeft className="w-5 h-5 rotate-[135deg]" />
            </div>
          </button>
        ))}
      </div>
    </motion.div>
  );
}

const HistoryCard: React.FC<{ item: HistoryItem, onClick: () => void }> = ({ item, onClick }) => {
  const percent = Math.min(100, Math.max(0, (item.progress / item.duration) * 100));
  
  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex-shrink-0 w-48 snap-start cursor-pointer group"
      onClick={onClick}
    >
      <div className="aspect-video relative rounded-xl overflow-hidden bg-white/5 border border-white/10 shadow-lg">
        <SafeImage src={item.video.thumbnail} className="w-full h-full object-cover" alt="" />
        <div className="absolute bottom-1 right-1 bg-black/80 text-[9px] px-1 py-0.5 rounded-md font-bold">{item.video.duration}</div>
        
        {/* PROGRESS BAR */}
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
          <div className="h-full bg-brand-red shadow-[0_0_8px_#ff0000]" style={{ width: `${percent}%` }} />
        </div>
      </div>
      <div className="mt-2 space-y-1">
        <h3 className="text-[12px] font-bold text-white/90 line-clamp-2 leading-tight group-hover:text-brand-red transition-colors">{item.video.title}</h3>
        <p className="text-[10px] text-white/40 font-medium truncate">{item.video.channel}</p>
      </div>
    </motion.div>
  );
}

function SafeImage({ src, alt, className }: { src: string, alt: string, className: string }) {
  const [error, setError] = useState(false);
  const [retryWithMq, setRetryWithMq] = useState(false);

  useEffect(() => {
    setError(false);
    setRetryWithMq(false);
  }, [src]);

  const handleError = () => {
    if (!retryWithMq) {
      setRetryWithMq(true);
    } else {
      setError(true);
    }
  };

  if (error) {
    return (
      <div className={`${className} bg-white/5 flex items-center justify-center`}>
        <Play className="w-8 h-8 text-white/10" />
      </div>
    );
  }

  const finalSrc = retryWithMq ? src.replace('hqdefault.jpg', 'mqdefault.jpg') : src;

  return (
    <img 
      src={finalSrc} 
      alt={alt} 
      className={className}
      onError={handleError}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
}

const VideoCard: React.FC<{ video: Video, onClick: () => void }> = ({ video, onClick }) => {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      className="flex flex-col group cursor-pointer active:bg-white/5 transition-all p-2 rounded-xl" 
      onClick={onClick}
    >
      <div className="aspect-video relative overflow-hidden rounded-xl bg-[#151515] shadow-lg">
        <SafeImage 
          src={video.thumbnail} 
          alt={video.title} 
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute bottom-2 right-2 bg-black/80 text-[10px] px-1.5 py-0.5 rounded-md font-bold text-white">
          {video.duration}
        </div>
        <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
           <div className="w-12 h-12 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center border border-white/20">
              <Play className="w-6 h-6 fill-white text-white translate-x-0.5" />
           </div>
        </div>
      </div>
      
      <div className="mt-3 flex gap-3">
        <div className="w-9 h-9 rounded-full bg-white/5 shrink-0 overflow-hidden border border-white/10 flex items-center justify-center">
           <span className="text-xs font-black text-brand-red">{video.channel[0]}</span>
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-bold leading-tight text-white/90 line-clamp-2 mb-1 group-hover:text-brand-red transition-colors">
            {video.title}
          </h3>
          <div className="text-[11px] text-white/40 font-medium">
             <p className="hover:text-white/70 transition-colors">{video.channel}</p>
             <p className="mt-0.5">{video.views} • {video.time}</p>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function Toggle({ label, desc, active, onToggle }: { label: string, desc: string, active: boolean, onToggle?: () => void }) {
  return (
    <div 
      className="flex items-center justify-between p-5 bg-black/40 rounded-[2rem] border border-white/5 cursor-pointer hover:bg-white/5 transition-all group"
      onClick={onToggle}
    >
      <div>
        <h4 className="text-sm font-black group-hover:text-brand-red transition-colors italic">{label}</h4>
        <p className="text-[10px] text-white/20 font-medium">{desc}</p>
      </div>
      <div className={`w-12 h-6 rounded-full p-1.5 transition-all ${active ? "bg-brand-red shadow-[0_0_12px_rgba(255,0,0,0.4)]" : "bg-white/10"}`}>
        <div className={`h-full aspect-square bg-white rounded-full shadow-lg transition-all ${active ? "ml-auto" : "ml-0"}`} />
      </div>
    </div>
  );
}

function ActionButton({ icon, label, red = false }: { icon: React.ReactNode, label: string, red?: boolean }) {
  return (
    <button className={`flex items-center gap-2 px-6 py-3.5 rounded-2xl text-[10px] uppercase tracking-widest font-black border transition-all active:scale-95 ${red ? "bg-brand-red/10 border-brand-red/20 text-brand-red hover:bg-brand-red/20" : "bg-white/5 border-white/10 hover:bg-white/10 text-white/60"}`}>
      {icon} {label}
    </button>
  );
}

function NavButton({ icon, label, active = false, onClick }: { icon: React.ReactNode, label: string, active?: boolean, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`relative flex flex-col items-center gap-2 transition-all outline-none ${active ? "opacity-100" : "opacity-20 hover:opacity-100"}`}
    >
      <div className={active ? "text-brand-red drop-shadow-[0_0_10px_rgba(255,0,0,0.6)]" : "text-white"}>
        {icon}
      </div>
      <span className={`text-[10px] font-black uppercase tracking-[0.2em] transition-colors ${active ? "text-white" : "text-inherit"}`}>{label}</span>
      {active && (
        <motion.div 
          layoutId="nav-pill" 
          className="absolute -bottom-3 w-1.5 h-1.5 bg-brand-red rounded-full" 
          initial={false}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
        />
      )}
    </button>
  );
}
