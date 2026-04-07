import express from 'express';
import axios from 'axios';
import cors from 'cors';
import sqlite3Pkg from 'sqlite3';

const sqlite3 = sqlite3Pkg.verbose();
const app = express();
app.use(express.json());
app.use(cors());

// Conexão com o Banco
const db = new sqlite3.Database('./safecheck.db');

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS access_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operator_id TEXT,
        machine_id TEXT,
        status TEXT, -- 'LIBERADO', 'BLOQUEADO' ou 'SAIU'
        reason TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
});

// Função Auxiliar para salvar no banco
function salvarLog(operatorId, machineId, status, reason) {
    db.run(`INSERT INTO access_logs (operator_id, machine_id, status, reason) VALUES (?, ?, ?, ?)`, 
    [operatorId, machineId, status, reason]);
}

// ---------------- ROTAS ----------------

// ROTA 1: Entrada (Bipe de Crachá via Python)
app.post('/api/scan-nfc', async (req, res) => {
    const { operatorId, machineId } = req.body;
    try {
        const pythonResponse = await axios.get('http://localhost:5000/check-epi');
        if (pythonResponse.data.status === 'success') {
            salvarLog(operatorId, machineId, 'LIBERADO', 'EPIs confirmados');
            res.json({ authorized: true, message: "Acesso Liberado", checklist: ["Verificar Válvula", "Limpar Área"] });
        } else {
            salvarLog(operatorId, machineId, 'BLOQUEADO', 'EPI ausente');
            res.status(403).json({ authorized: false, error: "Acesso Bloqueado: Coloque os EPIs." });
        }
    } catch (error) {
        salvarLog(operatorId, machineId, 'BLOQUEADO', 'Falha na checagem (Câmera offline)');
        res.status(403).json({ authorized: false, error: "Acesso Bloqueado: Verificação indisponível." });
    }
});

// ROTA 2: Saída Normal (Operador saindo)
app.post('/api/exit', (req, res) => {
    const { operatorId, machineId } = req.body;
    salvarLog(operatorId, machineId, 'SAIU', 'Operador deixou o posto');
    res.json({ message: "Saída registrada com sucesso." });
});

// ROTA 3: Saída Manual (TST forçando saída)
app.post('/api/force-exit', (req, res) => {
    const { operatorId, machineId, reason } = req.body;
    const motive = reason || "Saída registrada manualmente pelo TST";
    salvarLog(operatorId, machineId, 'SAIU', `SAÍDA MANUAL: ${motive}`);
    res.json({ message: `Saída do operador ${operatorId} registrada.` });
});

// ROTA 4: Buscar Logs para o Dashboard
app.get('/api/logs', (req, res) => {
    const { operatorId, date } = req.query;
    let query = `SELECT * FROM access_logs WHERE 1=1`;
    let params = [];

    if (operatorId) {
        query += ` AND operator_id LIKE ?`;
        params.push(`%${operatorId}%`);
    }
    if (date) {
        query += ` AND date(timestamp) = ?`;
        params.push(date);
    }

    query += ` ORDER BY timestamp DESC LIMIT 50`;

    db.all(query, params, (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        
        // CORREÇÃO AQUI: Devolvemos os dados dentro do pacote { data: ... }
        res.json({ data: rows }); 
    });
});

// ROTA 5: Apagar TODOS os registros (Limpar Banco)
app.delete('/api/logs', (req, res) => {
    db.run(`DELETE FROM access_logs`, function(err) {
        if (err) return res.status(500).json({ error: err.message });
        db.run(`DELETE FROM sqlite_sequence WHERE name='access_logs'`, function(err) {
            res.json({ message: "Todos os registros apagados!" });
        });
    });
});

// ROTA 6: RANKING DE SEGURANÇA (Gamificação)
app.get('/api/ranking', (req, res) => {
    // Agora busca pela coluna "status" correta
    db.all(`SELECT operator_id, status FROM access_logs`, [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        
        const placar = {};

        rows.forEach(row => {
            if (!placar[row.operator_id]) {
                placar[row.operator_id] = 0;
            }
            
            // Agora usa os nomes corretos do seu banco: 'LIBERADO' e 'BLOQUEADO'
            if (row.status === 'LIBERADO') {
                placar[row.operator_id] += 10;
            } else if (row.status === 'BLOQUEADO') {
                placar[row.operator_id] -= 5;
            }
        });

        const ranking = Object.keys(placar).map(operador => ({
            operador: operador,
            score: placar[operador]
        })).sort((a, b) => b.score - a.score);

        res.json(ranking);
    });
});

// Iniciar servidor
app.listen(3000, () => console.log('🚀 Backend atualizado e rodando na porta 3000'));