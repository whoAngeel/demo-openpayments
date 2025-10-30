sequenceDiagram
participant C as Cliente (Frontend)
participant B as Backend (Orquestador)
participant S as Servicio Open Payments
participant W1 as Billetera Remitente
participant W2 as Billetera Receptora

    note over C,W2: Fase 1: Iniciar la transferencia
    C->>B: POST /api/test/quick-transfer<br/>{receiverWalletAddress, amount}
    activate B
    B->>S: Obtener info de wallet remitente
    S->>W1: GET walletAddressInfo
    W1-->>S: URLs de recursos (outgoingPayments, authServer)
    S-->>B: Información de wallet
    B->>S: Solicitar Grant (permiso)
    S->>W1: POST grant request
    W1-->>S: Grant pendiente + URL interactiva
    S-->>B: Grant pendiente + URL interactiva
    B-->>C: testId + URL interactiva
    deactivate B

    note over C,W2: Fase 2: Autorización interactiva
    C->>W1: Abrir URL interactiva (autorización)
    activate W1
    W1->>C: Formulario de autorización
    C->>W1: Confirmar autorización
    W1-->>C: Redirección a callback con interact_ref
    deactivate W1

    note over C,W2: Fase 3: Completar la transferencia
    C->>B: POST /api/test/transfer/:testId/complete<br/>{interactRef}
    activate B
    B->>S: Continuar Grant (interact_ref)
    S->>W1: POST continue grant
    W1-->>S: Grant aprobado + accessToken
    S-->>B: Grant aprobado + accessToken
    B->>S: Crear pago saliente
    S->>W1: POST outgoingPayment
    W1->>W2: Transferir fondos a receptor
    W2-->>W1: Confirmación
    W1-->>S: Pago creado/completado
    S-->>B: Pago creado/completado
    B-->>C: Detalles del pago
    deactivate B

    note over C,W2: Fase 4: Verificar estado (opcional)
    C->>B: GET /api/test/transfer/:testId/status
    B->>S: Verificar estado del pago
    S->>W1: GET outgoingPayment
    W1-->>S: Estado actual del pago
    S-->>B: Estado actual del pago
    B-->>C: Estado actual del pago
