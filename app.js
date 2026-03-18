document.addEventListener('DOMContentLoaded', () => {
    // State 
    let orcamentos = JSON.parse(localStorage.getItem('crm_orcamentos')) || [];
    let currentUser = JSON.parse(localStorage.getItem('crm_user'));

    const USERS = [
        { user: 'LUCAS', pass: '1234', role: 'ADMIN' },
        { user: 'JULIO', pass: '1234', role: 'ADMIN' },
        { user: 'MARCIO', pass: '1234', role: 'USUARIO' }
    ];

    // Elements
    const views = document.querySelectorAll('.view');
    const navBtns = document.querySelectorAll('.nav-btn');
    const fileInput = document.getElementById('file-input');
    const dropZone = document.getElementById('drop-zone');
    const uploadStatus = document.getElementById('upload-status');
    const vendorFilter = document.getElementById('vendor-filter');
    const vendorFilterOrcamentos = document.getElementById('vendor-filter-orcamentos');
    const sortFilter = document.getElementById('sort-filter');
    const statusFilter = document.getElementById('status-filter');
    const searchInput = document.getElementById('search-orcamentos');

    // Navigation
    navBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const viewName = btn.dataset.view;
            navBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            views.forEach(v => v.classList.remove('active'));
            document.getElementById(`view-${viewName}`).classList.add('active');

            document.getElementById('view-title').innerText = btn.innerText;

            if (viewName === 'dashboard') updateDashboard();
            if (viewName === 'orcamentos') updateOrcamentosTable();
        });
    });

    // Upload & Parse logic
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        if (e.dataTransfer.files.length) {
            handleFile(e.dataTransfer.files[0]);
        }
    });

    fileInput.addEventListener('change', (e) => {
        if (e.target.files.length) {
            handleFile(e.target.files[0]);
        }
    });

    function cleanString(str) {
        if (!str) return '';
        return str.trim();
    }

    function handleFile(file) {
        uploadStatus.innerHTML = '<span style="color:var(--text-main);">Processando...</span>';

        Papa.parse(file, {
            encoding: "ISO-8859-1",
            complete: function (results) {
                const data = results.data;
                let headerRowIdx = -1;

                // Find Header Row
                for (let i = 0; i < Math.min(20, data.length); i++) {
                    const rowStr = data[i].join('').toLowerCase();
                    if (rowStr.includes('rçamento') || (rowStr.includes('data') && rowStr.includes('parceiro'))) {
                        headerRowIdx = i;
                        break;
                    }
                }

                if (headerRowIdx === -1) {
                    uploadStatus.innerHTML = '<span class="error-text">Erro: Não foi possível encontrar os cabeçalhos no arquivo CSV. Verifique o formato.</span>';
                    return;
                }

                const headers = data[headerRowIdx].map(h => cleanString(h).toLowerCase());

                // Map column indices
                const colMap = {
                    id: headers.findIndex(h => h.includes('rçamento') || h.includes('nº') || h.includes('numero')),
                    data: headers.findIndex(h => h === 'data'),
                    parceiro: headers.findIndex(h => h === 'parceiro'),
                    valor: headers.findIndex(h => h.includes('valor')),
                    vendedor: headers.findIndex(h => h.includes('funcion') || h.includes('vendedor')),
                    whatsapp: headers.findIndex(h => h.includes('whatsapp')),
                    ligarEm: headers.findIndex(h => h.includes('ligar')),
                    status: headers.findIndex(h => h === 'status'),
                    obs: headers.findIndex(h => h.includes('observa'))
                };

                let novosCount = 0;
                let atualizadosCount = 0;

                // Process rows
                for (let i = headerRowIdx + 1; i < data.length; i++) {
                    const row = data[i];
                    if (!row || row.length < Math.max(...Object.values(colMap).filter(idx => idx >= 0))) continue; // invalid config

                    const idCol = colMap.id >= 0 ? row[colMap.id] : '';
                    if (!idCol) continue;

                    const id = cleanString(idCol);
                    if (!id || isNaN(id.replace(/\+/g, ''))) continue; // skip empty/invalid IDs

                    const cleanedId = id.replace(/\+/g, '');

                    let rowStatus = colMap.status >= 0 ? cleanString(row[colMap.status]).toUpperCase() : 'EM ABERTO';
                    if (!rowStatus) rowStatus = 'EM ABERTO';

                    const newOrcamento = {
                        id: cleanedId,
                        data: colMap.data >= 0 ? cleanString(row[colMap.data]) : '',
                        parceiro: colMap.parceiro >= 0 ? cleanString(row[colMap.parceiro]) : '',
                        valor: colMap.valor >= 0 ? cleanString(row[colMap.valor]) : '',
                        vendedor: colMap.vendedor >= 0 ? cleanString(row[colMap.vendedor]) : '',
                        whatsapp: colMap.whatsapp >= 0 ? cleanString(row[colMap.whatsapp]).replace(/\D/g, '') : '',
                        ligarEm: colMap.ligarEm >= 0 ? cleanString(row[colMap.ligarEm]) : '',
                        status: rowStatus,
                        obs: colMap.obs >= 0 ? cleanString(row[colMap.obs]) : '',
                        progresso: ''
                    };

                    const existingIdx = orcamentos.findIndex(o => o.id === cleanedId);
                    if (existingIdx >= 0) {
                        // Merge fields but keep manually entered states in CRM if desired
                        // For a simple CRM we just update latest details from ERP
                        orcamentos[existingIdx].parceiro = newOrcamento.parceiro;
                        orcamentos[existingIdx].valor = newOrcamento.valor;
                        orcamentos[existingIdx].vendedor = newOrcamento.vendedor;
                        // For status, let's keep CRM status unless CSV says otherwise maybe?
                        // Let's rely on CSV mostly but we don't overwrite progresso.
                        atualizadosCount++;
                    } else {
                        orcamentos.push(newOrcamento);
                        novosCount++;
                    }
                }

                saveData();
                populateFilters();
                updateDashboard();
                updateOrcamentosTable();
                uploadStatus.innerHTML = `<span class="success-text">Sucesso! ${novosCount} novos orçamentos inseridos, ${atualizadosCount} atualizados.</span>`;
            },
            error: function (err) {
                uploadStatus.innerHTML = `<span class="error-text">Erro ao processar CSV: ${err.message}</span>`;
            }
        });
    }

    function saveData() {
        localStorage.setItem('crm_orcamentos', JSON.stringify(orcamentos));
    }

    // Dashboard Logic
    function updateDashboard() {
        const selectedVendor = vendorFilter.value;

        let filtered = orcamentos;
        if (selectedVendor !== 'all') {
            filtered = orcamentos.filter(o => o.vendedor && o.vendedor.toLowerCase() === selectedVendor.toLowerCase());
        }

        const totalVendas = filtered.filter(o => ['VENDIDO', 'FECHADO'].includes(o.status)).length;
        const totalAbertos = filtered.filter(o => o.status === 'EM ABERTO').length;

        const totalCompletados = filtered.filter(o => ['VENDIDO', 'FECHADO', 'DESISTIU', 'COMPROU FORA', 'NAO RESPONDE'].includes(o.status)).length;
        const conversao = totalCompletados > 0 ? Math.round((totalVendas / totalCompletados) * 100) : 0;

        document.getElementById('kpi-total-vendas').innerText = totalVendas;
        document.getElementById('kpi-conversao').innerText = `${conversao}%`;
        document.getElementById('kpi-abertos').innerText = totalAbertos;

        // Populate recent open table
        const tbody = document.querySelector('#dashboard-open-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        const abertosList = filtered.filter(o => o.status === 'EM ABERTO').slice(0, 15);

        if (abertosList.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 20px;">Nenhum orçamento em aberto.</td></tr>';
        }

        abertosList.forEach(o => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${o.id}</strong></td>
                <td>${o.parceiro}</td>
                <td>${o.vendedor}</td>
                <td>R$ ${o.valor}</td>
                <td>${o.ligarEm}</td>
            `;
            tbody.appendChild(tr);
        });

        // Sum in Aberto per Vendor
        const sumTbody = document.querySelector('#dashboard-vendor-sum-table tbody');
        if (sumTbody) {
            sumTbody.innerHTML = '';

            const vendorSums = {};
            filtered.filter(o => o.status === 'EM ABERTO').forEach(o => {
                const v = o.vendedor || 'Desconhecido';
                const valstr = o.valor || '0';
                // Convert Brazilian format "1.234,50" -> 1234.50
                const val = parseFloat(valstr.replace(/\./g, '').replace(',', '.')) || 0;
                if (!vendorSums[v]) vendorSums[v] = 0;
                vendorSums[v] += val;
            });

            const sortedVendors = Object.keys(vendorSums).sort((a, b) => vendorSums[b] - vendorSums[a]);

            if (sortedVendors.length === 0) {
                sumTbody.innerHTML = '<tr><td colspan="2" style="text-align:center; padding: 20px;">Nenhum valor em aberto.</td></tr>';
            }

            sortedVendors.forEach(v => {
                const trAmount = document.createElement('tr');
                const formatted = vendorSums[v].toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                trAmount.innerHTML = `
                    <td>${v}</td>
                    <td><strong style="color:var(--warning);">R$ ${formatted}</strong></td>
                `;
                sumTbody.appendChild(trAmount);
            });
        }
    }
    vendorFilter.addEventListener('change', updateDashboard);

    function populateFilters() {
        const vendors = [...new Set(orcamentos.map(o => o.vendedor).filter(v => v))].sort();

        const currentVendor = vendorFilter.value;
        const currentVendorOrc = vendorFilterOrcamentos.value;

        vendorFilter.innerHTML = '<option value="all">Por vendedor</option>';
        if (vendorFilterOrcamentos) vendorFilterOrcamentos.innerHTML = '<option value="all">Por vendedor</option>';

        vendors.forEach(v => {
            const opt = document.createElement('option');
            opt.value = v;
            opt.innerText = v;
            if (v === currentVendor) opt.selected = true;
            vendorFilter.appendChild(opt);

            if (vendorFilterOrcamentos) {
                const optOrc = document.createElement('option');
                optOrc.value = v;
                optOrc.innerText = v;
                if (v === currentVendorOrc) optOrc.selected = true;
                vendorFilterOrcamentos.appendChild(optOrc);
            }
        });
    }

    // Orçamentos List Logic
    window.getStatusClass = function (status) {
        switch (status) {
            case 'EM ABERTO': return 'status-aberto';
            case 'VENDIDO': case 'FECHADO': return 'status-vendido';
            case 'DESISTIU': return 'status-desistiu';
            case 'COMPROU FORA': case 'NAO RESPONDE': return 'status-fora';
            default: return 'status-default';
        }
    }

    function updateOrcamentosTable() {
        const tbody = document.querySelector('#orcamentos-table tbody');
        if (!tbody) return;
        tbody.innerHTML = '';

        const filterStatus = statusFilter.value;
        const filterVendor = vendorFilterOrcamentos.value;
        const searchTerms = searchInput.value.toLowerCase();

        let filtered = orcamentos.filter(o => {
            const matchStatus = filterStatus === 'all' || o.status === filterStatus;
            const matchVendor = filterVendor === 'all' || (o.vendedor && o.vendedor.toLowerCase() === filterVendor.toLowerCase());
            const matchSearch = (o.parceiro && o.parceiro.toLowerCase().includes(searchTerms)) || (o.id && o.id.includes(searchTerms));
            return matchStatus && matchVendor && matchSearch;
        });

        const sortValue = sortFilter.value;
        if (sortValue === 'valor-desc') {
            filtered.sort((a, b) => {
                const valA = parseFloat((a.valor || '0').replace(/\./g, '').replace(',', '.'));
                const valB = parseFloat((b.valor || '0').replace(/\./g, '').replace(',', '.'));
                return valB - valA;
            });
        } else if (sortValue === 'cliente-asc') {
            filtered.sort((a, b) => (a.parceiro || '').localeCompare(b.parceiro || ''));
        }

        if (filtered.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding: 30px;">Nenhum registro encontrado.</td></tr>';
            return;
        }

        filtered.slice(0, 100).forEach(o => {
            const tr = document.createElement('tr');

            // Build WhatsApp Link
            const dataMsg = o.data ? o.data : 'hoje';
            const wppMsg = encodeURIComponent(`Olá, tudo bem? Temos um orçamento de nº ${o.id} feito no dia ${dataMsg} , gostariamos de saber o que falta para fecharmos essa venda?`);
            const targetPhone = o.whatsapp && o.whatsapp.length >= 10 ? `55${o.whatsapp}` : '';
            const wppLink = targetPhone ? `https://wa.me/${targetPhone}?text=${wppMsg}` : '#';

            tr.innerHTML = `
                <td><strong>${o.id}</strong></td>
                <td>${o.data}</td>
                <td>${o.parceiro}</td>
                <td>R$ ${o.valor}</td>
                <td>${o.vendedor}</td>
                <td><span class="status-badge ${getStatusClass(o.status)}">${o.status}</span></td>
                <td>${o.ligarEm}</td>
                <td>
                    <div style="display:flex; gap:8px;">
                        <button class="btn-icon" onclick="openEditModal('${o.id}')" title="Editar / Adicionar Update">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        <a href="${wppLink}" target="_blank" class="btn-icon btn-whatsapp" title="WhatsApp Mensagem" 
                           ${!targetPhone ? 'style="opacity:0.3; pointer-events:none;"' : ''}>
                            <i class="fa-brands fa-whatsapp"></i>
                        </a>
                        ${currentUser && currentUser.role === 'ADMIN' ? `<button class="btn-icon btn-danger" onclick="deleteOrcamento('${o.id}')" title="Apagar Orçamento"><i class="fa-solid fa-trash"></i></button>` : ''}
                    </div>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    statusFilter.addEventListener('change', updateOrcamentosTable);
    if (vendorFilterOrcamentos) vendorFilterOrcamentos.addEventListener('change', updateOrcamentosTable);
    if (sortFilter) sortFilter.addEventListener('change', updateOrcamentosTable);
    searchInput.addEventListener('input', updateOrcamentosTable);

    // Make available globally
    window.openEditModal = function (id) {
        const orc = orcamentos.find(o => o.id === id);
        if (!orc) return;

        document.getElementById('edit-id').value = id;
        document.getElementById('modal-orcamento-id').innerText = id;

        document.getElementById('edit-status').value = orc.status || 'EM ABERTO';
        document.getElementById('edit-ligar-em').value = orc.ligarEm || '';
        document.getElementById('edit-obs').value = orc.obs || '';
        document.getElementById('edit-responso').value = orc.progresso || '';

        const modal = document.getElementById('edit-modal');
        modal.classList.add('show');
    };

    document.querySelector('.close-btn').addEventListener('click', () => {
        document.getElementById('edit-modal').classList.remove('show');
    });

    document.getElementById('edit-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('edit-id').value;
        const orc = orcamentos.find(o => o.id === id);

        if (orc) {
            orc.status = document.getElementById('edit-status').value;
            orc.ligarEm = document.getElementById('edit-ligar-em').value;
            orc.progresso = document.getElementById('edit-responso').value;

            saveData();
            updateOrcamentosTable();

            // Only update dashboard if visible to save paint ops
            if (document.getElementById('view-dashboard').classList.contains('active')) {
                updateDashboard();
            }

            document.getElementById('edit-modal').classList.remove('show');
        }
    });

    // Close modal on outside click
    window.onclick = function (event) {
        const modal = document.getElementById('edit-modal');
        if (event.target == modal) {
            modal.classList.remove('show');
        }
    }

    window.deleteOrcamento = function (id) {
        if (confirm(`Tem certeza que deseja apagar o orçamento ${id}?`)) {
            orcamentos = orcamentos.filter(o => o.id !== id);
            saveData();
            updateOrcamentosTable();
            if (document.getElementById('view-dashboard').classList.contains('active')) {
                updateDashboard();
            }
        }
    };

    // Login Logic
    document.getElementById('login-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const u = document.getElementById('login-user').value.toUpperCase();
        const p = document.getElementById('login-pass').value;
        const auth = USERS.find(x => x.user === u && x.pass === p);

        if (auth) {
            currentUser = { name: auth.user, role: auth.role };
            localStorage.setItem('crm_user', JSON.stringify(currentUser));
            document.getElementById('login-error').style.display = 'none';
            // Clear passwords
            document.getElementById('login-user').value = '';
            document.getElementById('login-pass').value = '';
            checkLogin();
        } else {
            document.getElementById('login-error').style.display = 'block';
        }
    });

    document.getElementById('logout-btn').addEventListener('click', () => {
        currentUser = null;
        localStorage.removeItem('crm_user');
        checkLogin();
    });

    function checkLogin() {
        if (!currentUser) {
            document.getElementById('login-screen').style.display = 'flex';
            document.getElementById('app').style.display = 'none';
        } else {
            document.getElementById('login-screen').style.display = 'none';
            document.getElementById('app').style.display = 'flex';

            document.getElementById('user-name-display').innerText = currentUser.name;
            document.getElementById('user-avatar').innerText = currentUser.name.charAt(0);

            // Permissions
            const uploadBtn = document.querySelector('[data-view="upload"]');
            const dashBtn = document.querySelector('[data-view="dashboard"]');

            if (currentUser.role === 'USUARIO') {
                uploadBtn.style.display = 'none';
                dashBtn.style.display = 'none';
                // Force user to always see Orçamentos and not dashboard
                document.querySelector('[data-view="orcamentos"]').click();
            } else {
                uploadBtn.style.display = 'flex';
                dashBtn.style.display = 'flex';
                // Admins see Dashboard by default
                if (document.getElementById('view-upload').classList.contains('active') || document.getElementById('login-screen').style.display === 'none' && !document.querySelector('.view.active').id) {
                    dashBtn.click();
                }
            }

            // Re-render
            populateFilters();
            updateDashboard();
            updateOrcamentosTable();
        }
    }

    // Init
    checkLogin();
});
