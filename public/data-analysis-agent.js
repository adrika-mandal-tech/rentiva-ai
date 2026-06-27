// Data Analysis Agent Initialization for RENTIVA.ai
// Connects UI components to the Interactive Data Analysis Engine

document.addEventListener('DOMContentLoaded', () => {
    console.log('🤖 Data Analysis Agent initializing...');
    
    // Initialize the engine if it exists
    if (typeof InteractiveDataAnalysisEngine !== 'undefined') {
        window.dataAnalysisEngine = new InteractiveDataAnalysisEngine();
        console.log('✅ Interactive Data Analysis Engine started.');
    } else if (typeof DataAnalysisEngine !== 'undefined') {
        window.dataAnalysisEngine = new DataAnalysisEngine();
        console.log('✅ Basic Data Analysis Engine started.');
    } else {
        console.warn('⚠️ No data analysis engine found. AI features may be limited.');
    }

    // Add some visual polish to the analysis elements if they exist
    const analyticsSection = document.getElementById('analyticsSection');
    if (analyticsSection) {
        analyticsSection.style.transition = 'opacity 0.5s ease-in-out';
        analyticsSection.style.opacity = '0';
        
        // Simple intersection observer to fade in
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.style.opacity = '1';
                }
            });
        }, { threshold: 0.1 });
        
        observer.observe(analyticsSection);
    }
});
