# ppe_detector.py
from flask import Flask, jsonify
import random 

app = Flask(__name__)

@app.route('/check-epi', methods=['GET'])
def verify_ppe():
    
    epi_ok = random.choices([True, False], weights=[0.9, 0.1])[0]
    
    if epi_ok:
        return jsonify({"status": "success", "message": "EPIs detectados. Liberação concedida."})
    else:
        return jsonify({"status": "error", "message": "FALHA: Capacete ou óculos não detectados."}), 403

if __name__ == '__main__':
    app.run(port=5000)