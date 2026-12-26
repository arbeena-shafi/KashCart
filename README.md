# KashCart – Multi-Seller Grocery Shopping Application

A full-stack grocery e-commerce web application that brings customers and sellers together on a single platform.

KashCart provides a customer-facing shopping interface and a dedicated seller dashboard, supported by a Node.js and Express.js backend with an SQLite database.

## Project Overview

KashCart allows customers to browse grocery products, search for items, manage their shopping cart, and place orders. Sellers can manage their products and inventory, process orders, monitor business activity, and access reports through a separate dashboard.

The application was developed as an MCA academic project.

## Key Features

### Customer Module
- Customer registration and login
- Browse and search grocery products
- View product categories and bestsellers
- Add products to the shopping cart
- Place orders and view order history
- Manage customer profile
- Contact the administrator

### Seller Module
- Seller registration and login
- Product management
- Inventory and stock management
- Order management
- Seller dashboard with business statistics
- Sales reports and customer information
- Seller profile and settings management
- Support ticket management

### Backend and Additional Features
- RESTful APIs using Express.js
- Cookie-based session authentication
- Role-based authorization for different user types
- Password hashing using bcrypt
- SQLite database integration
- File uploads using Multer
- Email functionality using Nodemailer (implemented and tested)
- Product search and category normalization
- Bestseller calculation based on order data
- Dynamic stock calculation across multiple sellers
- Error handling for unavailable backend services

## Technology Stack

| Component | Technologies |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js, Express.js |
| Database | SQLite |
| Authentication | Cookie-based sessions, bcrypt |
| File Uploads | Multer |
| Email | Nodemailer |
| Development Tools | Visual Studio Code |

## System Architecture

The application consists of three main components:

1. **Customer Frontend:** Provides the grocery shopping experience.
2. **Seller Frontend:** Provides product, inventory, order and business management features.
3. **Backend Server and Database:** Handles API requests, authentication, business logic and data storage.

## Database

KashCart uses SQLite for persistent data storage.

The core database tables include:

- `users`
- `products`
- `product_sellers`
- `orders`
- `order_items`

These tables support user management, product information, seller-specific product listings and order processing.

## Authentication and Authorization

- User passwords are hashed using bcrypt.
- Cookie-based sessions are used for authentication.
- Role-based middleware controls access to protected routes.
- Seller accounts support account-status checks.

## Running the Project Locally

### Prerequisites
- Node.js and npm
- Visual Studio Code
- Live Server extension (for serving the frontend)

### 1. Clone the repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd KashCart
```

### 2. Install backend dependencies

```bash
cd backend
npm install
```

### 3. Configure environment variables

Create a `.env` file inside the `backend` directory and configure the required environment variables, including the session secret and any email settings used by the application.

Do not upload your actual `.env` file or credentials to GitHub.

### 4. Start the backend

```bash
npm start
```

The backend runs on:

`http://localhost:5001`

### 5. Open the frontend

Open the project folder in Visual Studio Code and use Live Server.

Customer interface:

`http://127.0.0.1:5500/customer/html/index.html`

Seller interface:

`http://127.0.0.1:5500/seller/html/login.html`

## Project Limitations

- No integrated online payment gateway.
- No real-time notifications.
- No direct customer-to-seller messaging.
- Additional security and deployment improvements are required before production use.

## Future Enhancements

- Payment gateway integration
- Real-time order notifications
- Customer-seller messaging
- Further UI improvements
- Cloud deployment

## Project Objective

KashCart demonstrates the development of a multi-user e-commerce application involving frontend development, backend API integration, database management, authentication, authorization and business-oriented dashboard functionality.