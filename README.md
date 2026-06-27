# RentMate Pro - AI-Powered Property Management

A modern, responsive property management application built with Next.js and Tailwind CSS that helps landlords efficiently manage rental properties, generate payment slips, and track payments with AI-powered insights.

## 🚀 Features

### ✅ Completed Features

- **Dynamic Tenant Management**: Replace generic unit numbers with personalized tenant names (Ankita, Radhika, Arnabh)
- **Comprehensive Charge Management**: 
  - Electricity charges with automatic calculation
  - Optional water supply charges with customizable rates
  - Additional "other charges" field with rate per unit
- **Dynamic Tenant Addition**: Add unlimited tenant cards (4th, 5th, etc.) as needed
- **Smart Slip Generation**: Generate professional payment receipts including all charges
- **Responsive Design**: Fully mobile-responsive UI using Tailwind CSS
- **Modern UI/UX**: Beautiful gradient designs, smooth animations, and intuitive interface
- **Data Persistence**: Local storage integration for saving tenant data and payment records
- **Dark Mode Support**: Toggle between light and dark themes
- **Real-time Calculations**: Automatic total calculations as you type

### 🎯 Key Improvements Made

1. **Tenant Personalization**: Changed from "Unit 1, 2, 3" to "Ankita, Radhika, Arnabh" with their respective units
2. **Enhanced Charge Fields**: Added water supply and other charges with rate per unit inputs for all cards
3. **Dynamic Card Management**: Ability to add/remove tenant cards dynamically
4. **Updated Slip Generation**: All new fields are included in generated slips
5. **Responsive UI**: Complete redesign with Tailwind CSS for better mobile experience
6. **Modern Architecture**: Migrated from static HTML to dynamic Next.js application

## 🛠️ Tech Stack

- **Frontend**: Next.js 14, React 18, TypeScript
- **Styling**: Tailwind CSS with custom gradient designs
- **Icons**: Lucide React
- **State Management**: React Hooks with Local Storage
- **Build Tool**: Next.js with TypeScript support

## 📦 Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd "RENT Tracker_Project"
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Run the development server**
   ```bash
   npm run dev
   ```

4. **Open your browser**
   Navigate to [http://localhost:3000](http://localhost:3000)

## 🎮 Usage

### Main Application (`/`)
- **Generate Slips Tab**: Manage tenant payments and generate receipts
- **Tenants Tab**: View and manage all tenants
- **Payment Records Tab**: Track payment history

### Landing Page (`/landing`)
- Modern marketing page with AI assistant demo
- Feature showcase and dashboard preview
- Responsive design with smooth animations

## 📋 How to Use

### Adding a New Tenant
1. Click the "Add Tenant" button
2. Enter tenant details (name, unit description)
3. Fill in rent amount and other charges as needed
4. The new tenant card will be added automatically

### Generating Payment Slips
1. Fill in current and previous meter readings
2. Enter monthly rent amount
3. Add optional water charges (units consumed × rate per unit)
4. Add optional other charges (units × rate per unit)
5. Total is calculated automatically
6. Click "Save Record" to store or "Print" to generate receipt

### Managing Tenants
- View all tenants in the Tenants dashboard
- Edit tenant information
- Delete tenants (only for dynamically added ones)
- Track payment status

## 🎨 Design Features

- **Gradient Themes**: Beautiful pink-to-purple gradients throughout
- **Responsive Grid**: Adapts from 1 to 4 columns based on screen size
- **Smooth Animations**: Hover effects, transitions, and micro-interactions
- **Dark Mode**: Toggle between light and dark themes
- **Card-based Layout**: Clean, modern card design for each tenant

## 🔧 Configuration

### Electricity Rate
The electricity rate is set to ₹10 per unit by default. To change this, modify the `ELECTRICITY_RATE` constant in `app/page.tsx`.

### Customization
- Colors and themes can be customized in `tailwind.config.js`
- Additional tenant fields can be added to the `Tenant` interface
- UI components are modular and can be easily extended

## 📱 Mobile Responsiveness

The application is fully responsive and works seamlessly on:
- Desktop (1200px+): 4-column grid
- Tablet (768px-1199px): 2-column grid  
- Mobile (<768px): Single column layout

## 💾 Data Storage

All data is stored locally in the browser:
- Tenant information: `localStorage.getItem('tenants')`
- Payment records: `localStorage.getItem('rentRecords')`
- Theme preference: `localStorage.getItem('theme')`

## 🚀 Deployment

### Build for Production
```bash
npm run build
npm start
```

### Vercel (Recommended)
1. Push code to GitHub
2. Connect repository to Vercel
3. Deploy automatically

### Other Platforms
The application can be deployed to any platform supporting Next.js:
- Netlify
- AWS Amplify
- DigitalOcean App Platform
- Railway

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🆘 Support

If you encounter any issues or have questions:
1. Check the existing issues in the repository
2. Create a new issue with detailed description
3. Include screenshots if applicable

## 🔄 Migration from HTML Version

If you're migrating from the original HTML version:
1. All existing data in localStorage will be preserved
2. The new version includes enhanced features and better UX
3. Bookmarks to `index.html` should be updated to the root URL

---

**Built with ❤️ for property managers who want to modernize their rental business.**
