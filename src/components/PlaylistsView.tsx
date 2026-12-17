import React, { useState } from 'react';
import { useMusic } from '../context/MusicContext';
import { Track } from '../types/music';
import { Artwork } from './MediaFallback';
import { ListMusic, Plus, Play, Trash2, Image as ImageIcon } from 'lucide-react';

interface PlaylistsViewProps {
  onOpenTrackDetails: (track: Track) => void;
}

export const PlaylistsView: React.FC<PlaylistsViewProps> = ({ onOpenTrackDetails }) => {
  const {
    playlists,
    tracks,
    canManageContent,
    createPlaylist,
    removeTrackFromPlaylist,
    playPlaylist,
    playTrack,
  } = useMusic();

  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);

  const selectedPlaylist =
    playlists.find((p) => p.id === selectedPlaylistId) || playlists[0] || null;
  const canEditSelected = selectedPlaylist ? canManageContent(selectedPlaylist.creatorId) : false;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const newId = await createPlaylist(newTitle.trim(), newDesc.trim(), coverFile);
    setSelectedPlaylistId(newId);
    setIsCreateOpen(false);
    setNewTitle('');
    setNewDesc('');
    setCoverFile(null);
  };

  const currentPlaylistTracks = selectedPlaylist
    ? selectedPlaylist.trackIds
        .map((id) => tracks.find((t) => t.id === id))
        .filter((t): t is Track => Boolean(t))
    : [];

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <ListMusic className="w-6 h-6 text-cyan-400" />
            <span>Playlists &amp; Mixtapes</span>
          </h1>
          <p className="text-xs text-neutral-400">
            Curate track collections and stream continuous playlists
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="flex items-center gap-2 px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-white font-bold rounded-xl text-xs border border-neutral-700 transition-all whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 text-cyan-400" />
          <span>Create New Playlist</span>
        </button>
      </div>

      {playlists.length === 0 || !selectedPlaylist ? (
        <div className="p-12 text-center border border-dashed border-neutral-800 rounded-2xl bg-neutral-900/30 space-y-3">
          <ListMusic className="w-10 h-10 text-neutral-600 mx-auto" />
          <p className="text-sm text-neutral-300">No playlists created yet.</p>
          <p className="text-xs text-neutral-500">
            Create a playlist to collect and queue your favorite tracks.
          </p>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold text-xs rounded-lg transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create First Playlist</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Playlists Sidebar */}
          <div className="lg:col-span-4 space-y-3">
            <span className="text-xs font-mono uppercase text-neutral-400 font-semibold px-1">
              Playlists ({playlists.length})
            </span>

            <div className="space-y-2">
              {playlists.map((pl) => (
                <button
                  type="button"
                  key={pl.id}
                  onClick={() => setSelectedPlaylistId(pl.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center gap-3 ${
                    selectedPlaylist.id === pl.id
                      ? 'bg-neutral-900 border-cyan-500/60 shadow-md shadow-cyan-950/20'
                      : 'bg-neutral-900/50 border-neutral-800 hover:border-neutral-700'
                  }`}
                >
                  <div className="w-12 h-12 rounded-lg overflow-hidden border border-neutral-800 shrink-0">
                    <Artwork
                      src={pl.coverUrl}
                      alt={pl.title}
                      seed={pl.id}
                      className="w-full h-full object-cover"
                      iconClassName="w-5 h-5 text-cyan-400/70"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-white truncate">{pl.title}</h4>
                    <p className="text-xs text-neutral-400 truncate">
                      {pl.creatorName} · {pl.trackIds.length}{' '}
                      {pl.trackIds.length === 1 ? 'track' : 'tracks'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Selected Playlist Panel */}
          <div className="lg:col-span-8 p-6 rounded-2xl border border-neutral-800 bg-neutral-900/60 space-y-6">
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
              <div className="w-32 h-32 rounded-xl overflow-hidden border border-neutral-800 shadow-xl shrink-0">
                <Artwork
                  src={selectedPlaylist.coverUrl}
                  alt={selectedPlaylist.title}
                  seed={selectedPlaylist.id}
                  className="w-full h-full object-cover"
                  iconClassName="w-10 h-10 text-cyan-400/70"
                />
              </div>
              <div className="space-y-2 text-center sm:text-left flex-1 min-w-0">
                <span className="text-xs font-mono uppercase text-cyan-400 font-semibold">
                  Playlist
                </span>
                <h2 className="text-2xl font-bold text-white tracking-tight truncate">
                  {selectedPlaylist.title}
                </h2>
                {selectedPlaylist.description && (
                  <p className="text-xs text-neutral-300 leading-relaxed">
                    {selectedPlaylist.description}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3 pt-2 justify-center sm:justify-start">
                  <button
                    type="button"
                    onClick={() => playPlaylist(selectedPlaylist)}
                    disabled={currentPlaylistTracks.length === 0}
                    className="flex items-center gap-2 px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-neutral-950 font-bold rounded-xl text-xs shadow-md transition-all"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                    <span>Play All</span>
                  </button>
                  <span className="text-xs font-mono text-neutral-400 tabular-nums">
                    {currentPlaylistTracks.length}{' '}
                    {currentPlaylistTracks.length === 1 ? 'track' : 'tracks'} ·{' '}
                    {Math.floor(currentPlaylistTracks.reduce((acc, t) => acc + t.duration, 0) / 60)}{' '}
                    mins
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-4 border-t border-neutral-800">
              <span className="text-xs font-mono uppercase text-neutral-400 font-semibold">
                Track List
              </span>

              {currentPlaylistTracks.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-neutral-800 rounded-xl text-neutral-500 text-xs">
                  This playlist has no tracks yet. Add tracks using the + button on any track card in
                  Explore.
                </div>
              ) : (
                <div className="divide-y divide-neutral-800/60 text-xs">
                  {currentPlaylistTracks.map((track, i) => (
                    <div
                      key={track.id}
                      className="py-2.5 px-3 rounded-lg hover:bg-neutral-800/40 flex items-center justify-between transition-colors gap-3"
                    >
                      <div className="flex items-center gap-3 truncate min-w-0">
                        <span className="font-mono text-neutral-500 w-5 text-center shrink-0 tabular-nums">
                          {i + 1}
                        </span>
                        <div className="w-8 h-8 rounded overflow-hidden shrink-0 border border-neutral-800">
                          <Artwork
                            src={track.coverUrl}
                            alt={track.title}
                            seed={track.id}
                            className="w-full h-full object-cover"
                            iconClassName="w-4 h-4 text-cyan-400/70"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenTrackDetails(track)}
                              className="font-semibold text-white hover:text-cyan-400 truncate max-w-xs text-left"
                            >
                              {track.title}
                            </button>
                            {track.isExplicit && (
                              <span className="text-[9px] font-bold bg-neutral-800 border border-neutral-700 text-red-400 px-1 rounded shrink-0">
                                E
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-neutral-400 truncate block">
                            {track.artistName} ·{' '}
                            <span className="font-mono text-cyan-400">{track.aiTool}</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 font-mono tabular-nums text-neutral-400 shrink-0">
                        <span>
                          {Math.floor(track.duration / 60)}:
                          {(track.duration % 60).toString().padStart(2, '0')}
                        </span>
                        <button
                          type="button"
                          onClick={() => playTrack(track)}
                          className="p-1.5 rounded bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500 hover:text-neutral-950 transition-colors"
                          title="Play"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>
                        {canEditSelected && (
                          <button
                            type="button"
                            onClick={() => removeTrackFromPlaylist(selectedPlaylist.id, track.id)}
                            className="p-1.5 text-neutral-500 hover:text-red-400 transition-colors"
                            title="Remove from playlist"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Playlist Modal */}
      {isCreateOpen && (
        <div className="fixed inset-0 z-50 bg-neutral-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ListMusic className="w-5 h-5 text-cyan-400" />
              <span>Create New Playlist</span>
            </h3>

            <div className="space-y-1">
              <label className="text-xs font-mono text-neutral-300">Playlist Title *</label>
              <input
                type="text"
                maxLength={100}
                placeholder="e.g. Late Night Synth"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                required
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-mono text-neutral-300">Description</label>
              <textarea
                rows={2}
                maxLength={1000}
                placeholder="Mood or theme of this playlist..."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-mono text-neutral-300">Cover Image (Optional)</label>
              <label className="border border-dashed border-neutral-700 hover:border-cyan-500 rounded-lg p-3 flex items-center gap-2 cursor-pointer text-xs text-neutral-300 bg-neutral-950/60">
                <ImageIcon className="w-4 h-4 text-neutral-400 shrink-0" />
                <span className="truncate">{coverFile ? coverFile.name : 'Choose cover from device'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) setCoverFile(e.target.files[0]);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsCreateOpen(false);
                  setCoverFile(null);
                }}
                className="px-4 py-2 text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-neutral-950 rounded-lg transition-colors"
              >
                Create Playlist
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
