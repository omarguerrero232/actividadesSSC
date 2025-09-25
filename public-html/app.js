document.addEventListener('DOMContentLoaded', () => {
    const tituloInput = document.getElementById('tituloInput');
    const agregarBtn = document.getElementById('agregarBtn');
    const listaTareas = document.getElementById('listaTareas');
    const limpiarBtn = document.getElementById('limpiarBtn');

    // ----- Service Worker: registro -----
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/proyecto/sw.js') // Asegúrate que la ruta es correcta
        .then(reg => {
            console.log('Service Worker registrado:', reg.scope);
        })
        .catch(err => {
            console.warn('No se pudo registrar el Service Worker:', err);
        });
    }

    // ----- Wrapper para Fetch con manejo de sesión expirada (401) -----
    async function fetchConReautenticacion(url, options) {
        const response = await fetch(url, options);
        if (response.status === 401) {
            // La sesión ha expirado.
            alert('Tu sesión ha expirado. Serás redirigido para iniciar sesión de nuevo.');
            // Forzar una recarga completa de la página para reiniciar el flujo de autenticación SAML.
            window.location.reload();
            // Devolver una promesa que nunca se resuelve para detener la ejecución del código que llamó a fetch.
            return new Promise(() => {});
        }
        return response;
    }

    // ----- Cola offline (localStorage) -----
    const manageQueue = (key, value) => {
        try {
            if (value === undefined) { // Getter
                return JSON.parse(localStorage.getItem(key) || '[]');
            }
            localStorage.setItem(key, JSON.stringify(value)); // Setter
        } catch (e) { return []; }
    };

    async function flushQueue() {
        // --- Enviar tareas nuevas ---
        const q = manageQueue('taskQueue');
        if (q.length > 0) {
            console.log('Intentando enviar cola de tareas nuevas:', q.length);
            const newQueue = [];
            for (const item of q) {
                try {
                    const res = await fetchConReautenticacion('tareas.php', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ titulo: item.titulo })
                    });
                    const data = await res.json();
                    if (data.status === 'success') {
                        const li = document.querySelector(`li[data-id="${item.localId}"]`);
                        // Si la tarea todavía existe en la UI, actualizamos su ID.
                        if (li) li.dataset.id = data.id;
                    } else {
                        newQueue.push(item);
                    }
                } catch (err) {
                    newQueue.push(item);
                }
            }
            const processedCount = q.length - newQueue.length;
            manageQueue('taskQueue', newQueue);
            if (newQueue.length === 0) console.log('Cola de nuevas tareas enviada.');
            if (processedCount > 0) {
                console.log(`${processedCount} tareas nuevas sincronizadas.`);
                cacheTasksLocally(); // Actualizamos el caché local con los nuevos datos del servidor.
            }
        }

        // --- Enviar tareas para eliminar ---
        const delQ = manageQueue('deleteQueue');
        if (delQ.length > 0) {
            console.log('Intentando enviar cola de eliminaciones:', delQ.length);
            const newDelQueue = [];
            for (const id of delQ) {
                try {
                    const res = await fetchConReautenticacion('tareas.php', {
                        method: 'DELETE',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id })
                    });
                    const data = await res.json();
                    if (data.status !== 'success') {
                        newDelQueue.push(id);
                    }
                } catch (err) {
                    newDelQueue.push(id);
                }
            }
            manageQueue('deleteQueue', newDelQueue);
            if (newDelQueue.length === 0) console.log('Cola de eliminaciones enviada.');
        }

        // --- Enviar tareas para actualizar (toggle) ---
        const updQ = manageQueue('updateQueue');
        if (updQ.length > 0) {
            console.log('Intentando enviar cola de actualizaciones:', updQ.length);
            const newUpdQueue = [];
            for (const id of updQ) {
                try {
                    const res = await fetchConReautenticacion('tareas.php', {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id })
                    });
                    const data = await res.json();
                    if (data.status !== 'success') {
                        newUpdQueue.push(id);
                    }
                } catch (err) {
                    newUpdQueue.push(id);
                }
            }
            manageQueue('updateQueue', newUpdQueue);
            if (newUpdQueue.length === 0) console.log('Cola de actualizaciones enviada.');
        }
    }

    window.addEventListener('online', () => {
        console.log('Volviste online — intentando enviar cola.');
        flushQueue();
    });

    // Intentar enviar al inicio (si ya había conexión)
    if (navigator.onLine) flushQueue();

    // ----- Renderizado de tareas -----
    function renderTarea(tarea) {
        const li = document.createElement('li');
        li.textContent = tarea.titulo;
        li.dataset.id = tarea.id ?? tarea.localId ?? '';

        li.style.textDecoration = tarea.estado === 'completada' ? 'line-through' : 'none';
        li.style.color = tarea.estado === 'completada' ? 'gray' : 'black';

        li.addEventListener('click', e => {
            if (e.target.tagName !== 'BUTTON') toggleTareaEstado(li.dataset.id, li);
        });

        const btnEliminar = document.createElement('button');
        btnEliminar.textContent = '❌';
        btnEliminar.style.marginLeft = '10px';
        btnEliminar.addEventListener('click', () => eliminarTarea(li.dataset.id, li));
        li.appendChild(btnEliminar);

        listaTareas.insertBefore(li, listaTareas.firstChild);
    }

    // ----- Toggle estado -----
    function toggleTareaEstado(id, li) {
        // si es id local (offline) solo cambiamos UI y dejaremos que al sync lo cree
        if (!id || String(id).startsWith('local-')) {
            const completed = li.style.textDecoration !== 'line-through';
            li.style.textDecoration = completed ? 'line-through' : 'none';
            li.style.color = completed ? 'gray' : 'black';
            return;
        }

        fetchConReautenticacion('tareas.php', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
        })
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                li.style.textDecoration = data.estado === 'completada' ? 'line-through' : 'none';
                li.style.color = data.estado === 'completada' ? 'gray' : 'black';
            } else alert('Error al actualizar la tarea: ' + data.message);
        })
        .catch(err => {
            console.error('Error de conexión:', err);
            // aplicar cambio visual local
            const completed = li.style.textDecoration !== 'line-through';
            li.style.textDecoration = completed ? 'line-through' : 'none';
            li.style.color = completed ? 'gray' : 'black';

            // Añadir a la cola de actualización y registrar sync
            const updQ = manageQueue('updateQueue');
            if (!updQ.includes(id)) updQ.push(id); // Evitar duplicados en la cola
            manageQueue('updateQueue', updQ);

            if ('serviceWorker' in navigator && 'SyncManager' in window) {
                navigator.serviceWorker.ready.then(reg => {
                    return reg.sync.register('sync-tasks');
                }).then(() => {
                    console.log('Sincronización de actualización registrada.');
                }).catch(syncErr => {
                    console.error('No se pudo registrar la sincronización de actualización:', syncErr);
                });
            }
        });
    }

    // ----- Eliminar tarea -----
    function eliminarTarea(id, li) {
        if (!confirm('¿Deseas eliminar esta tarea?')) return;

        // --- Actualización optimista del caché local ---
        // Se ejecuta para online y offline, asegurando que el caché siempre esté al día.
        try {
            const cachedTasks = JSON.parse(localStorage.getItem('cachedTasks') || '[]');
            // `id` puede ser string o number, así que comparamos de forma no estricta.
            const updatedTasks = cachedTasks.filter(task => task.id != id);
            localStorage.setItem('cachedTasks', JSON.stringify(updatedTasks));
        } catch (e) {
            console.error("Error al actualizar cachedTasks al eliminar:", e);
        }
        // --- Fin de la actualización del caché ---


        // Si es un ID local, la tarea aún no existe en el servidor.
        // Simplemente la eliminamos de la cola de creación y de la vista.
        if (!id || String(id).startsWith('local-')) {
            li.remove();
            // Eliminar de la cola de 'nuevas tareas' para que no se cree al volver online.
            const q = manageQueue('taskQueue').filter(x => x.localId !== id);
            manageQueue('taskQueue', q);
            return;
        }

        // Para tareas que ya existen en el servidor, intentamos el borrado.
        fetchConReautenticacion('tareas.php', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
        })
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                // La UI ya se actualiza de forma optimista, pero confirmamos la eliminación del elemento.
                li.remove();
            }
            else alert('Error al eliminar la tarea: ' + data.message);
        })
        .catch(err => {
            console.log('Modo offline: La eliminación se ha encolado para sincronización.', err.message);
            // MODO OFFLINE: Si falla el fetch, la quitamos de la vista,
            // la añadimos a la cola de borrado y registramos una sincronización.
            li.remove();
            const delQ = manageQueue('deleteQueue');
            if (!delQ.includes(id)) delQ.push(id); // Evitar duplicados
            manageQueue('deleteQueue', delQ);

            if ('serviceWorker' in navigator && 'SyncManager' in window) {
                navigator.serviceWorker.ready.then(reg => {
                    return reg.sync.register('sync-tasks');
                }).then(() => {
                    console.log('Sincronización de borrado registrada.');
                }).catch(syncErr => {
                    console.error('No se pudo registrar la sincronización de borrado:', syncErr);
                });
            }
        });
    }

    // ----- Agregar tarea (con soporte offline en cola) -----
    function agregarTarea() {
        const titulo = tituloInput.value.trim();
        if (!titulo) { alert('Por favor, escribe el título de la tarea.'); return; }

        // crear un id local para poder mostrar inmediatamente
        const localId = 'local-' + Date.now();
        renderTarea({ localId, titulo, estado: 'pendiente' });
        tituloInput.value = '';

        const payload = { titulo };

        // intentar envío normal
        fetchConReautenticacion('tareas.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        })
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success') {
                // reemplazar el li local: buscar por localId y poner el id real
                const li = document.querySelector(`li[data-id="${localId}"]`);
                if (li) li.dataset.id = data.id;
                // guardar copia en cachedTasks para fallback
                cacheTasksLocally();
            } else {
                throw new Error(data.message || 'Error en respuesta');
            }
        })
        .catch(err => {
            // Si falla (offline), guardarlo en la cola local y registrar para Background Sync
            console.warn('No se pudo enviar la tarea al servidor. Se guarda en cola local.', err);
            const q = manageQueue('taskQueue');
            q.push({ localId, titulo });
            manageQueue('taskQueue', q);

            // Registrar para Background Sync
            if ('serviceWorker' in navigator && 'SyncManager' in window) {
                navigator.serviceWorker.ready.then(reg => {
                    return reg.sync.register('sync-tasks');
                }).then(() => {
                    console.log('Sincronización de tareas registrada.');
                }).catch(syncErr => {
                    console.error('No se pudo registrar la sincronización:', syncErr);
                });
            }
        });
    }

    // ----- Cargar tareas (intentar red, fallback cache/localStorage) -----
    function cargarTareas() {
        const offlineQueue = manageQueue('taskQueue');
        const deletedOffline = manageQueue('deleteQueue');

        fetchConReautenticacion('tareas.php')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success' && Array.isArray(data.data)) {
                // Guardar copia local como fallback
                localStorage.setItem('cachedTasks', JSON.stringify(data.data));
                renderMergedTasks(data.data, offlineQueue, deletedOffline);
            } else {
                // Si la red falla pero la respuesta no es la esperada, usamos el caché
                cargarDesdeCache();
            }
        })
        .catch(err => {
            console.warn('No se pudo cargar tareas desde el servidor, usando cache local.', err);
            cargarDesdeCache();
        });
    }

    function cargarDesdeCache() {
        const offlineQueue = manageQueue('taskQueue');
        const deletedOffline = manageQueue('deleteQueue');
        try {
            const cached = JSON.parse(localStorage.getItem('cachedTasks') || '[]');
            renderMergedTasks(cached, offlineQueue, deletedOffline);
        } catch (e) { console.error("Error al cargar desde caché:", e); }
    }

    function renderMergedTasks(serverTasks, newTasks, deletedTasks) {
        listaTareas.innerHTML = '';
        const deletedIds = new Set(deletedTasks.map(String));
        const serverTaskIds = new Set(serverTasks.map(t => String(t.id)));

        // 1. Filtrar tareas del servidor que no han sido borradas offline
        const finalServerTasks = serverTasks.filter(t => !deletedIds.has(String(t.id)));
        // 2. Filtrar tareas nuevas que no hayan sido sincronizadas por error
        const finalNewTasks = newTasks.filter(t => !serverTaskIds.has(String(t.id)));

        [...finalServerTasks, ...finalNewTasks].forEach(renderTarea);
    }

    // Guardar una copia local de las tareas (GET) para fallback offline
    function cacheTasksLocally() {
        fetchConReautenticacion('tareas.php')
        .then(res => res.json())
        .then(data => {
            if (data.status === 'success' && Array.isArray(data.data)) {
                localStorage.setItem('cachedTasks', JSON.stringify(data.data));
            }
        })
        .catch(() => { /* no importa si falla */ });
    }

    // ----- Event Listeners -----
    agregarBtn.addEventListener('click', agregarTarea);
    tituloInput.addEventListener('keydown', e => { if (e.key === 'Enter') agregarTarea(); });
    limpiarBtn?.addEventListener('click', () => {
        if (!confirm('¿Deseas eliminar todas las tareas?')) return;
        // Puedes implementar borrado masivo por servidor si lo deseas
    });

    // ----- Lógica de Logout -----
    const logoutForm = document.getElementById('logoutForm');
    const logoutBtn = document.getElementById('logoutBtn');

    function performLogout() {
        if (!confirm('¿Deseas cerrar sesión?')) return;
        // Redirigimos al script de logout.php.
        // Este se encargará de todo el proceso de cierre de sesión y la redirección final.
        window.location.href = 'logout.php';
    }

    if (logoutBtn) {
        logoutBtn.addEventListener('click', e => {
            e.preventDefault();
            performLogout();
        });
    }

    // Por si el usuario presiona "Enter" dentro del form, prevenimos submit nativo
    if (logoutForm) {
        logoutForm.addEventListener('submit', e => {
            e.preventDefault();
            performLogout();
        });
    }

    // ----- Inicialización -----
    cargarTareas();

    // Escuchar mensajes del Service Worker para forzar la sincronización
    navigator.serviceWorker.addEventListener('message', event => {
        if (event.data && event.data.type === 'SYNC_NOW') {
            console.log('Mensaje de SYNC_NOW recibido del Service Worker. Iniciando sincronización.');
            flushQueue();
        }
    });
});