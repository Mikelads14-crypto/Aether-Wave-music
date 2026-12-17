import React, { useEffect, useState } from 'react';
import { Track } from '../types/music';
import { useMusic } from '../context/MusicContext';
import { Artwork } from './MediaFallback';
import { X, Plus, Check, ListMusic } from 'lucide-react';

interface AddToPlaylistModalProps {
  track: Track | null;
  onClose: () => void;
}

export const AddToPlaylistModal: React.FC<AddToPlaylistModalProps> = ({ track, onClose }) => {
  const { playlists, canManageContent, addTrackToPlaylist, createPlaylist } = useMusic();
  const ownedPlaylists = playlists.filter((p) => canManageContent(p.creatorId));
  const [newTitle, setNewTitle] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [addedPlaylists, setAddedPlaylists] = useState<Set<string>>(new Set());

  useEffect(() => {
    setAddedPlaylists(new Set());
    setIsCreating(false);
    setNewTitle('');
  }, [track?.id]);

  if (!track) return null;

  const handleAdd = async (playlistId: string) => {
    await addTrackToPlaylist(playlistId, track.id);
    setAddedPlaylists((prev) => new Set(prev).add(playlistId));
    setTimeout(() => {
      onClose();
    }, 600);
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const newId = await createPlaylist(newTitle.trim(), `Curated playlist featuring ${track.title}`);
    await addTrackToPlaylist(newId, track.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-neutral-950/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between pb-2 border-b border-neutral-800">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ListMusic className="w-4 h-4 text-cyan-400" />
            <span>Add to Playlist</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-neutral-400">
          Select a playlist for <span className="text-white font-medium">"{track.title}"</span>:
        </p>

        <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar pr-1">
          {ownedPlaylists.length === 0 ? (
            <div className="p-4 text-center rounded-lg border border-dashed border-neutral-800 text-xs text-neutral-500">
              No personal playlists yet. Create your first one below.
            </div>
          ) : (
            ownedPlaylists.map((pl) => {
              const alreadyHas = pl.trackIds.includes(track.id) || addedPlaylists.has(pl.id);
              return (
                <button
                  type="button"
                  key={pl.id}
                  onClick={() => !alreadyHas && handleAdd(pl.id)}
                  disabled={alreadyHas}
                  className={`w-full p-2.5 rounded-lg flex items-center justify-between text-xs text-left transition-colors ${
                    alreadyHas
                      ? 'bg-neutral-950/40 text-neutral-500 cursor-default'
                      : 'bg-neutral-950 hover:bg-neutral-800 text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <div className="w-8 h-8 rounded overflow-hidden shrink-0 border border-neutral-800">
                      <Artwork
                        src={pl.coverUrl}
                        alt={pl.title}
                        seed={pl.id}
                        className="w-full h-full object-cover"
                        iconClassName="w-4 h-4 text-cyan-400/70"
                      />
                    </div>
                    <span className="truncate font-medium">{pl.title}</span>
                  </div>
                  {alreadyHas ? (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Plus className="w-4 h-4 text-neutral-400 shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="pt-2 border-t border-neutral-800">
          {!isCreating ? (
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="w-full py-2 bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-200 rounded-lg flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create New Playlist</span>
            </button>
          ) : (
            <form onSubmit={handleCreateAndAdd} className="space-y-2">
              <input
                type="text"
                placeholder="New Playlist Name"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                autoFocus
                className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded-lg text-xs text-white focus:outline-none focus:border-cyan-500"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="px-3 py-1 text-xs text-neutral-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1 bg-cyan-500 hover:bg-cyan-400 text-neutral-950 font-bold text-xs rounded"
                >
                  Create & Add
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
