const express = require('express');
const { Sequelize, DataTypes } = require('sequelize');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(express.json());

// Database connection
const sequelize = new Sequelize('payment_db', 'app_user', 'StrongP@ssw0rd!', {
  host: 'payment-db', // must match docker-compose service name
  dialect: 'mssql',
  logging: false,
});

// Define Payment model
const Payment = sequelize.define('Payment', {
  payment_id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  order_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  amount: {
    type: DataTypes.FLOAT,
    allowNull: false,
  },
  method: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'PENDING',
  },
  reference: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true, // for idempotency
  },
  created_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
  },
});

// Endpoint to process payment
app.post('/v1/payments/charge', async (req, res) => {
  const { order_id, amount, method } = req.body;
  const idempotencyKey = req.headers['idempotency-key'];

  if (!order_id || !amount || !method || !idempotencyKey) {
    return res
      .status(400)
      .json({ error: 'Invalid request payload or missing Idempotency-Key' });
  }

  try {
    // check if payment with same idempotency key exists
    const existingPayment = await Payment.findOne({ where: { reference: idempotencyKey } });
    if (existingPayment) {
      return res.status(200).json(existingPayment);
    }

    // simulate payment success/failure (80% success)
    const paymentStatus = Math.random() > 0.2 ? 'SUCCESS' : 'FAILED';

    const payment = await Payment.create({
      order_id,
      amount,
      method,
      status: paymentStatus,
      reference: idempotencyKey,
    });

    res.status(201).json(payment);
  } catch (error) {
    console.error('Error processing payment:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Endpoint to refund payment
app.post('/v1/payments/refund', async (req, res) => {
  const { payment_id } = req.body;

  if (!payment_id) {
    return res.status(400).json({ error: 'payment_id is required' });
  }

  try {
    const payment = await Payment.findByPk(payment_id);
    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    if (payment.status !== 'SUCCESS') {
      return res.status(400).json({ error: 'Only successful payments can be refunded' });
    }

    payment.status = 'REFUNDED';
    await payment.save();

    res.json({ message: 'Payment refunded successfully', payment });
  } catch (error) {
    console.error('Error processing refund:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Health check endpoint
app.get('/v1/payments/health', (req, res) => {
  res.json({ status: 'Payment Service is running' });
});

// Sync DB and start server
sequelize
  .sync()
  .then(() => {
    app.listen(3004, () => {
      console.log('✅ Payment Service running on port 3004');
    });
  })
  .catch((err) => {
    console.error('❌ Database connection failed:', err);
  });
