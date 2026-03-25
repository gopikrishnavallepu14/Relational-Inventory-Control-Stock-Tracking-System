# Inventory Control & Stock Tracking System

## Project Overview
This project is a full-stack web application for managing product inventory, stock movement, and revenue tracking. It solves common manual inventory problems by providing a centralized dashboard with secure login, real-time stock updates, and transaction history.

## Objective
To build a practical inventory system that allows businesses to:
- Manage products efficiently
- Track stock-in and stock-out operations
- Monitor revenue generated from product sales
- Export inventory data for reporting

## Technology Stack
- Frontend: HTML, CSS, JavaScript
- Backend: Node.js, Express.js
- Database: MySQL
- Authentication/Security: express-session, bcrypt

## Core Features
- User login authentication
- Product CRUD (Create, Read, Update, Delete)
- Stock IN / Stock OUT with validation
- Transaction log with timestamps and remarks
- Revenue calculation
- CSV export of inventory report

## Database Design
Main tables:
- `users` (login credentials)
- `products` (inventory items)
- `transactions` (stock movement history)

Relational link:
- `transactions.product_id` references `products.product_id`

## Validation and Security
- Session-based route protection
- Password hash support via bcrypt
- Input validation for quantity, price, and IDs
- Error handling for invalid/unauthorized requests

## Demo Flow (for Reviewer)
1. Login using admin credentials  
2. Add a new product  
3. Update/edit product details  
4. Perform stock-out transaction  
5. View transaction history  
6. Check updated revenue  
7. Export inventory CSV report  

## Test Credentials
- Username: `admin`
- Password: `admin123`

## Conclusion
The system demonstrates full-stack integration, database relationship handling, authentication, and real-world inventory workflow automation.
