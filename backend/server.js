import express from 'express';
import axios from 'axios';
import cors from 'cors';
import sqlite3Pkg from 'sqlite3';

const sqlite3 = sqlite3Pkg.verbose();
const app = express();
app.use(express.json());
app.use(cors());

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

// ROTA 1: Entrada (Bipe de Crachá)
app.post('/api/scan-nfc', async (req, res) => {
    const { operatorId, machineId } = req.body;
    try {
        const pythonResponse = await axios.get('http://localhost:5000/check-epi');
        if (pythonResponse.data.status === 'success') {
            salvarLog(operatorId, machineId, 'LIBERADO', 'EPIs confirmados');
            res.json({ authorized: true, message: "Acesso Liberado", checklist: ["Verificar Válvula", "Limpar Área"] });
        }
    } catch (error) {
        salvarLog(operatorId, machineId, 'BLOQUEADO', 'EPI ausente');
        res.status(403).json({ authorized: false, error: "Acesso Bloqueado: Coloque os EPIs." });
    }
});

// ROTA 2: Saída (Simula o funcionário saindo da área)
app.post('/api/exit', (req, res) => {
    const { operatorId, machineId } = req.body;
    salvarLog(operatorId, machineId, 'SAIU', 'Operador deixou o posto');
    res.json({ message: "Saída registrada com sucesso." });
});
// ROTA 4: Saída Manual (TST deslogando o funcionário pelo painel)
app.post('/api/force-exit', (req, res) => {
    const { operatorId, machineId, reason } = req.body;
    
    // Registra que a saída foi feita de forma manual pelo sistema
    const motive = reason || "Saída registrada manualmente pelo TST";
    salvarLog(operatorId, machineId, 'SAIU', `SAÍDA MANUAL: ${motive}`);
    
    res.json({ message: `Saída do operador ${operatorId} registrada com sucesso.` });
});

// ROTA 3: Logs com FILTROS (ID e Data)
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
        res.json({ data: rows });
    });
});

function salvarLog(operatorId, machineId, status, reason) {
    db.run(`INSERT INTO access_logs (operator_id, machine_id, status, reason) VALUES (?, ?, ?, ?)`, 
    [operatorId, machineId, status, reason]);
}

app.listen(3000, () => console.log('🚀 Backend atualizado na porta 3000'));