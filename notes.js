    // ============================================================
    // In-Browser Notes Manager & GitHub Publisher
    // ============================================================
    (function() {
      const GITHUB_REPO_OWNER = 'shivanand-kundargi';
      const GITHUB_REPO_NAME = 'shivanand-kundargi.github.io';
      const NOTES_FILE_PATH = 'data/notes.json';
      const NOTES_API_URL = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/contents/${NOTES_FILE_PATH}`;
      const NOTES_INDEX_URL = 'notes.html?v=contents-3';
      const TOKEN_STORAGE_KEY = 'shivanand_gh_pat';

      let allNotes = [];
      const noteIdFromUrl = new URLSearchParams(window.location.search).get('id');
      const isNotePage = document.body.dataset.page === 'note';
      let notesLoaded = false;

      // Elements
      const notesContainer = document.getElementById('notes-container');
      const notesStatus = document.getElementById('notes-status');
      const tocContainer = document.getElementById('notes-toc');
      const categoryOptions = document.getElementById('note-categories');

      // Auth Elements
      const authTriggerBtn = document.getElementById('btn-auth-trigger');
      const newNoteBtn = document.getElementById('btn-new-note');
      const authLockBtn = document.getElementById('btn-auth-lock');
      const authModal = document.getElementById('auth-modal');
      const authForm = document.getElementById('auth-form');
      const ghTokenInput = document.getElementById('gh-token-input');
      const authErrorMsg = document.getElementById('auth-error-msg');

      // Editor Elements
      const editorModal = document.getElementById('editor-modal');
      const editorForm = document.getElementById('note-editor-form');
      const editorModalTitle = document.getElementById('editor-modal-title');
      const editNoteIdInput = document.getElementById('edit-note-id');
      const noteTitleInput = document.getElementById('note-title');
      const noteDateInput = document.getElementById('note-date');
      const notePaperInput = document.getElementById('note-paper');
      const noteVenueInput = document.getElementById('note-venue');
      const notePaperUrlInput = document.getElementById('note-paper-url');
      const noteCategoryInput = document.getElementById('note-category');
      const noteSummaryInput = document.getElementById('note-summary');
      const noteContentInput = document.getElementById('note-content');
      const notePreviewPane = document.getElementById('note-preview-pane');
      const tabWrite = document.getElementById('tab-write');
      const tabPreview = document.getElementById('tab-preview');
      const submitBtn = document.getElementById('btn-submit-note');
      const submitText = document.getElementById('btn-submit-text');
      const submitSpinner = document.getElementById('btn-submit-spinner');
      const publishStatusMsg = document.getElementById('publish-status-msg');

      function getToken() {
        return localStorage.getItem(TOKEN_STORAGE_KEY);
      }

      function isAuthor() {
        return !!getToken();
      }

      function updateAuthUI() {
        const unlocked = isAuthor();
        if (unlocked) {
          authTriggerBtn.style.display = 'none';
          newNoteBtn.style.display = 'inline-flex';
          authLockBtn.style.display = 'inline-flex';
        } else {
          authTriggerBtn.style.display = 'inline-flex';
          newNoteBtn.style.display = 'none';
          authLockBtn.style.display = 'none';
        }
        if (notesLoaded) renderNotes();
      }

      // ── Modal Helper ──────────────────────────────────────────
      function openModal(modal) {
        modal.removeAttribute('hidden');
        document.body.style.overflow = 'hidden';
      }

      function closeModal(modal) {
        modal.setAttribute('hidden', '');
        document.body.style.overflow = '';
      }

      document.querySelectorAll('[data-close-modal]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-close-modal');
          const m = document.getElementById(id);
          if (m) closeModal(m);
        });
      });

      [authModal, editorModal].forEach(m => {
        m.addEventListener('click', (e) => {
          if (e.target === m) closeModal(m);
        });
      });

      async function readRepositoryNotes(token) {
        const response = await fetch(`${NOTES_API_URL}?ref=main`, {
          cache: 'no-store',
          headers: { 'Authorization': `token ${token}`, 'Accept': 'application/vnd.github.v3+json' }
        });
        if (!response.ok) throw new Error(`Could not read the latest notes from GitHub (${response.status}).`);
        const file = await response.json();
        const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), char => char.charCodeAt(0));
        return { notes: JSON.parse(new TextDecoder().decode(bytes)), sha: file.sha };
      }

      async function commitNotes(token, notes, sha, message) {
        const bytes = new TextEncoder().encode(JSON.stringify(notes, null, 2) + '\n');
        const content = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''));
        const response = await fetch(NOTES_API_URL, {
          method: 'PUT',
          headers: {
            'Authorization': `token ${token}`,
            'Content-Type': 'application/json',
            'Accept': 'application/vnd.github.v3+json'
          },
          body: JSON.stringify({ message, content, sha, branch: 'main' })
        });
        if (response.status === 409) {
          throw new Error('The notes changed while you were working. Reload the page and try again.');
        }
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.message || `GitHub could not save the change (${response.status}).`);
        }
      }

      async function readPublicNotes() {
        const response = await fetch(`${NOTES_FILE_PATH}?_t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error('Could not load notes data.');
        return response.json();
      }

      // Read from GitHub in Author Mode so changes appear before Pages rebuilds.
      async function loadNotes() {
        const token = getToken();
        notesStatus.textContent = 'Loading…';
        notesStatus.style.display = 'block';
        try {
          const notes = token
            ? await readRepositoryNotes(token).then(file => file.notes).catch(readPublicNotes)
            : await readPublicNotes();
          if (token !== getToken()) return;
          allNotes = notes;
          notesLoaded = true;
          notesStatus.style.display = 'none';
          buildCategories();
          renderNotes();
        } catch (err) {
          if (token !== getToken()) return;
          console.error(err);
          notesStatus.textContent = 'Unable to load notes. Try reloading the page.';
        }
      }

      // Categories are named sections, rather than tags or filters.
      function buildCategories() {
        const categories = [...new Set(allNotes.map(note => note.category || 'Uncategorized'))]
          .sort((a, b) => a.localeCompare(b));
        categoryOptions.innerHTML = categories.map(category =>
          `<option value="${escapeHtml(category)}"></option>`).join('');
      }

      function renderIndex() {
        if (allNotes.length === 0) {
          tocContainer.innerHTML = '<p>No notes yet.</p>';
          return;
        }
        const categories = new Map();
        for (const note of allNotes) {
          const category = note.category || 'Uncategorized';
          if (!categories.has(category)) categories.set(category, []);
          categories.get(category).push(note);
        }
        const sections = [...categories.keys()].sort((a, b) => a.localeCompare(b));
        tocContainer.innerHTML = `<ul class="notes-contents-categories">${sections.map(category => {
          const notes = categories.get(category)
            .sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title));
          const links = notes.map(note =>
            `<li><a href="note.html?id=${encodeURIComponent(note.id)}">${escapeHtml(note.title)}</a></li>`
          ).join('');
          return `<li><h4>${escapeHtml(category)}</h4><ul class="notes-contents-links">${links}</ul></li>`;
        }).join('')}</ul>`;
      }

      function renderNotes() {
        if (!isNotePage) {
          renderIndex();
          return;
        }
        const note = allNotes.find(note => note.id === noteIdFromUrl);
        if (!note) {
          document.title = 'Note not found · Research Notes';
          document.querySelector('.section-heading h2').textContent = 'Note not found';
          document.querySelector('.notes-subtitle').textContent = '';
          notesContainer.innerHTML = `<div class="notes-empty-state">
            <p>This note may have been removed.</p>
          </div>`;
          return;
        }
        document.title = note.title + ' · Research Notes';
        document.querySelector('.section-heading h2').textContent = note.title;
        document.querySelector('.notes-subtitle').textContent = note.category || 'Uncategorized';
        const canonical = document.querySelector('link[rel="canonical"]');
        canonical.href = 'https://shivanandkundargi.com/note.html?id=' + encodeURIComponent(note.id);
        document.querySelector('meta[property="og:title"]').content = document.title;
        document.querySelector('meta[property="og:url"]').content = canonical.href;
        document.querySelector('meta[name="description"]').content = note.summary || note.title;

        const authorMode = isAuthor();
        const paperLink = note.paperUrl ? `<a href="${escapeHtml(note.paperUrl)}" class="note-paper-badge" target="_blank" rel="noopener noreferrer">📄 ${escapeHtml(note.paper || 'Paper')}</a>` : (note.paper ? `<span class="note-paper-badge">📄 ${escapeHtml(note.paper)}</span>` : '');
        const venueHtml = note.venue ? `<span class="note-venue-badge">${escapeHtml(note.venue)}</span>` : '';

        const authorControls = authorMode ? `
          <div class="note-author-actions">
            <button type="button" class="btn-note-edit" id="edit-note" title="Edit note">Edit note</button>
            <button type="button" class="btn-note-delete" id="delete-note">Delete note</button>
          </div>
        ` : '';

        notesContainer.innerHTML = `
          <article class="note-card animate-in visible" id="${escapeHtml(note.id)}">
            <div class="note-card-top">
              <div class="note-meta-badges">
                <span class="note-date">${escapeHtml(note.date || '')}</span>
                ${venueHtml}
                ${paperLink}
              </div>
              ${authorControls}
            </div>

            <p class="note-summary"><strong>Key Takeaway:</strong> ${escapeHtml(note.summary || '')}</p>

            <div class="note-content-rendered" id="content-${escapeHtml(note.id)}">
              ${renderMarkdown(note.content || '')}
            </div>
          </article>
        `;

        // Apply KaTeX math rendering to all rendered note cards
        if (window.renderMathInElement) {
          renderMathInElement(notesContainer, {
            delimiters: [
              { left: '$$', right: '$$', display: true },
              { left: '$', right: '$', display: false }
            ],
            throwOnError: false
          });
        }

        if (authorMode) {
          const editButton = document.getElementById('edit-note');
          const deleteButton = document.getElementById('delete-note');
          editButton.addEventListener('click', () => openEditorForEdit(note.id));
          deleteButton.addEventListener('click', () => deleteNote(note, editButton, deleteButton));
        }
      }

      function escapeHtml(str) {
        if (!str) return '';
        return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#039;');
      }

      function renderMarkdown(md) {
        if (window.marked && typeof marked.parse === 'function') {
          return marked.parse(md);
        }
        return escapeHtml(md).replace(/\n/g, '<br>');
      }

      // ── Auth Interactions ─────────────────────────────────────
      authTriggerBtn.addEventListener('click', () => {
        authErrorMsg.style.display = 'none';
        ghTokenInput.value = '';
        openModal(authModal);
        ghTokenInput.focus();
      });

      authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const token = ghTokenInput.value.trim();
        if (!token) return;

        authErrorMsg.style.display = 'none';
        const submitBtn = document.getElementById('btn-save-token');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verifying with GitHub...';

        try {
          // Verify token has access to this repository
          const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`, {
            headers: {
              'Authorization': `token ${token}`,
              'Accept': 'application/vnd.github.v3+json'
            }
          });

          if (!res.ok) {
            throw new Error('Token verification failed. Please ensure the token has access to ' + GITHUB_REPO_OWNER + '/' + GITHUB_REPO_NAME);
          }

          localStorage.setItem(TOKEN_STORAGE_KEY, token);
          closeModal(authModal);
          updateAuthUI();
          loadNotes();
        } catch (err) {
          authErrorMsg.textContent = err.message || 'Invalid token';
          authErrorMsg.style.display = 'block';
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Save & Unlock';
        }
      });

      authLockBtn.addEventListener('click', () => {
        if (confirm('Lock Author Mode? Your token will be cleared from this browser.')) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          updateAuthUI();
          loadNotes();
        }
      });

      // ── Note Composer Interactions ────────────────────────────
      newNoteBtn.addEventListener('click', () => {
        editorModalTitle.textContent = 'Create New Research Note';
        editNoteIdInput.value = '';
        editorForm.reset();
        noteDateInput.value = new Date().toISOString().split('T')[0];
        notePreviewPane.style.display = 'none';
        noteContentInput.style.display = 'block';
        tabWrite.classList.add('active');
        tabPreview.classList.remove('active');
        publishStatusMsg.style.display = 'none';
        openModal(editorModal);
        noteTitleInput.focus();
      });

      function openEditorForEdit(noteId) {
        const note = allNotes.find(n => n.id === noteId);
        if (!note) return;

        editorModalTitle.textContent = 'Edit Research Note';
        editNoteIdInput.value = note.id;
        noteTitleInput.value = note.title || '';
        noteDateInput.value = note.date || new Date().toISOString().split('T')[0];
        notePaperInput.value = note.paper || '';
        noteVenueInput.value = note.venue || '';
        notePaperUrlInput.value = note.paperUrl || '';
        noteCategoryInput.value = note.category || '';
        noteSummaryInput.value = note.summary || '';
        noteContentInput.value = note.content || '';

        notePreviewPane.style.display = 'none';
        noteContentInput.style.display = 'block';
        tabWrite.classList.add('active');
        tabPreview.classList.remove('active');
        publishStatusMsg.style.display = 'none';

        openModal(editorModal);
        noteTitleInput.focus();
      }

      // Tab toggling (Write vs Preview)
      tabWrite.addEventListener('click', () => {
        tabWrite.classList.add('active');
        tabPreview.classList.remove('active');
        noteContentInput.style.display = 'block';
        notePreviewPane.style.display = 'none';
      });

      tabPreview.addEventListener('click', () => {
        tabPreview.classList.add('active');
        tabWrite.classList.remove('active');
        noteContentInput.style.display = 'none';
        notePreviewPane.style.display = 'block';

        const raw = noteContentInput.value;
        notePreviewPane.innerHTML = renderMarkdown(raw);
        if (window.renderMathInElement) {
          renderMathInElement(notePreviewPane, {
            delimiters: [
              { left: '$$', right: '$$', display: true },
              { left: '$', right: '$', display: false }
            ],
            throwOnError: false
          });
        }
      });

      // ── GitHub API Committer ──────────────────────────────────
      editorForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const token = getToken();
        if (!token) {
          alert('You must unlock Author Mode with your token first.');
          return;
        }

        if (!noteCategoryInput.value.trim()) {
          noteCategoryInput.setCustomValidity('Enter a category name.');
          noteCategoryInput.reportValidity();
          return;
        }
        const isEdit = !!editNoteIdInput.value;
        const noteId = isEdit ? editNoteIdInput.value : createSlug(noteTitleInput.value);

        const newNote = {
          id: noteId,
          title: noteTitleInput.value.trim(),
          date: noteDateInput.value || new Date().toISOString().split('T')[0],
          paper: notePaperInput.value.trim(),
          venue: noteVenueInput.value.trim(),
          paperUrl: notePaperUrlInput.value.trim(),
          category: noteCategoryInput.value.trim(),
          summary: noteSummaryInput.value.trim(),
          content: noteContentInput.value.trim()
        };

        setPublishing(true, 'Connecting to GitHub repository...');

        try {
          const { notes: currentNotes, sha } = await readRepositoryNotes(token);
          if (isEdit) {
            const index = currentNotes.findIndex(note => note.id === noteId);
            if (index === -1) throw new Error('This note has been deleted.');
            currentNotes[index] = newNote;
          } else {
            currentNotes.unshift(newNote);
          }

          setPublishing(true, 'Publishing note…');
          const message = isEdit ? `Update note: ${newNote.title}` : `Add note: ${newNote.title}`;
          await commitNotes(token, currentNotes, sha, message);
          publishStatusMsg.className = 'publish-status success';
          publishStatusMsg.textContent = '✨ Note committed successfully! GitHub Pages will build in ~1 minute.';
          publishStatusMsg.style.display = 'block';

          setTimeout(() => {
            closeModal(editorModal);
            setPublishing(false);
            window.location.href = 'note.html?id=' + encodeURIComponent(noteId);
          }, 1200);

        } catch (err) {
          console.error(err);
          publishStatusMsg.className = 'publish-status error';
          publishStatusMsg.textContent = 'Error publishing note: ' + err.message;
          publishStatusMsg.style.display = 'block';
          setPublishing(false);
        }
      });

      // ── Delete Note ───────────────────────────────────────────
      async function deleteNote(note, editButton, deleteButton) {
        const token = getToken();
        if (!token || deleteButton.disabled) return;
        if (!confirm(`Delete “${note.title}” from Research Notes?`)) return;

        editButton.disabled = true;
        deleteButton.disabled = true;
        notesStatus.textContent = 'Deleting note…';
        notesStatus.style.display = 'block';

        try {
          const { notes, sha } = await readRepositoryNotes(token);
          const remaining = notes.filter(item => item.id !== note.id);
          if (remaining.length !== notes.length) {
            await commitNotes(token, remaining, sha, `Delete note: ${note.title}`);
          }
          window.location.replace(NOTES_INDEX_URL);
        } catch (err) {
          notesStatus.textContent = `Could not delete the note. ${err.message}`;
          editButton.disabled = false;
          deleteButton.disabled = false;
        }
      }

      function createSlug(text) {
        return (text || 'note')
          .toLowerCase()
          .replace(/[^\w\s-]/g, '')
          .trim()
          .replace(/[\s_-]+/g, '-')
          .replace(/^-+|-+$/g, '') + '-' + crypto.randomUUID();
      }

      function setPublishing(isPublishing, msg) {
        submitBtn.disabled = isPublishing;
        submitSpinner.style.display = isPublishing ? 'inline-block' : 'none';
        submitText.textContent = isPublishing ? (msg || 'Publishing...') : 'Publish & Commit to GitHub';
        if (isPublishing && msg) {
          publishStatusMsg.className = 'publish-status info';
          publishStatusMsg.textContent = msg;
          publishStatusMsg.style.display = 'block';
        }
      }

      noteCategoryInput.addEventListener('input', () => noteCategoryInput.setCustomValidity(''));

      // Initial load
      updateAuthUI();
      loadNotes();
    })();
