# KashCart – Multi-Seller Grocery Shopping Application

A full-stack grocery e-commerce web application that brings customers and sellers together on a single platform.

KashCart provides a customer-facing shopping interface and a dedicated seller dashboard, supported by a Node.js and Express.js backend with an SQLite database.

## Project Overview

KashCart allows customers to browse grocery products, search for items, manage their shopping carts, and place orders. Sellers can manage their products and inventory, process orders, monitor business activity, and access reports through a separate dashboard.

The application was developed as an MCA academic project.

## Key Features

### Customer Module

- Customer registration and login
- Browse and search grocery products
- View product categories and bestsellers
- Add products to the shopping cart
- Place orders and view order history
- Manage customer profiles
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

KashCart consists of three main components:

1. **Customer Frontend:** Provides the grocery shopping experience, including product browsing, cart management and order placement.
2. **Seller Frontend:** Provides product, inventory, order and business management functionality.
3. **Backend Server and Database:** Handles API requests, authentication, authorization, business logic and data storage.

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

### 1. Clone the Repository

```bash
git clone https://github.com/arbeena-shafi/KashCart.git
cd KashCart
```

### 2. Install Backend Dependencies

```bash
cd backend
npm install
```

### 3. Configure Environment Variables

Create a `.env` file inside the `backend` directory and configure the required environment variables, including the session secret and any email settings used by the application.

Do not upload your actual `.env` file or credentials to GitHub.

### 4. Start the Backend

```bash
npm start
```

The backend runs on:

`http://localhost:5001`

### 5. Open the Frontend

Open the project folder in Visual Studio Code and use the Live Server extension to serve the frontend.

**Customer Interface:**

`http://127.0.0.1:5500/customer/html/index.html`

**Seller Interface:**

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
- Further user interface improvements
- Cloud deployment

## Project Objective

KashCart demonstrates the development of a multi-user e-commerce application involving frontend development, backend API integration, database management, authentication, authorization and business-oriented dashboard functionality.
 
 ## Application Screenshots

The following screenshots demonstrate the customer interface, seller dashboard, product management and other features of KashCart.

### Customer Module

![Customer Homepage](Screenshots/01-customer-homepage.png)

![Multi-Seller View](Screenshots/02-multi-seller-view.png)

![Product Browsing](Screenshots/03-product-browsing.png)

![Product Browsing - Additional View](Screenshots/03-product-browsing%20%28II%29.png)

![Shopping Cart](Screenshots/04-shopping-cart.png)

![Order History](Screenshots/05-order-history.png)

![Customer Profile](Screenshots/06-customer-profile.png)

### Seller Dashboard

![Seller Dashboard](Screenshots/07-seller-dashboard.png)

![Seller Dashboard - Additional View](Screenshots/07-seller-dashboard%20%28II%29.png)

![Seller Dashboard - Additional View](Screenshots/07-seller-dashboard%20%28III%29.png)

### Product and Order Management

![Product Management](Screenshots/08-product-management.png)

![Product Management - Additional View](Screenshots/08-product-management%20%28II%29.png)

![Order Management](Screenshots/09-order-management.png)

![Order Management - Additional View](Screenshots/09-order-management%20%28II%29.png)

![Sales Reports](Screenshots/10-sales-reports.png)

![Customer Management](Screenshots/11-customer-management.png)

### Additional Features

![Admin Profile](Screenshots/12-admin-profile.png)

![Category Browsing](Screenshots/13-category-browsing.png)

![Search Functionality](Screenshots/14-seach-functionality.png)

![Role Selection](Screenshots/15-role-select.png)