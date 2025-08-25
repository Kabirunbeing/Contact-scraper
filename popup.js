// Popup script for Business Contact Extractor
class ContactExtractorUI {
    constructor() {
        this.contacts = [];
        this.initializeEventListeners();
    }

    initializeEventListeners() {
        document.getElementById('extractBtn').addEventListener('click', () => this.extractContacts());
        document.getElementById('clearBtn').addEventListener('click', () => this.clearResults());
        document.getElementById('exportCSV').addEventListener('click', () => this.exportData('csv'));
        document.getElementById('exportJSON').addEventListener('click', () => this.exportData('json'));
        document.getElementById('exportTXT').addEventListener('click', () => this.exportData('txt'));
    }

    async extractContacts() {
        const extractBtn = document.getElementById('extractBtn');
        const status = document.getElementById('status');
        const results = document.getElementById('results');
        
        extractBtn.disabled = true;
        extractBtn.textContent = '🔄 Extracting...';
        status.textContent = 'Scanning page for business contacts...';
        results.style.display = 'block';

        try {
            // Get active tab
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            
            // Check if we can access the tab
            if (!tab || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://') || tab.url.startsWith('edge://') || tab.url.startsWith('about:')) {
                throw new Error('Cannot access this page type');
            }

            // First inject the content script if needed
            try {
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    files: ['content.js']
                });
                
                // Small delay to ensure script is loaded
                await new Promise(resolve => setTimeout(resolve, 100));
            } catch (injectionError) {
                console.log('Content script might already be loaded:', injectionError);
            }

            // Send message to content script with timeout
            const response = await this.sendMessageWithTimeout(tab.id, { action: 'extractContacts' }, 5000);
            
            if (response.error) {
                throw new Error(response.error);
            }

            this.contacts = response.contacts || [];
            this.displayResults(response);
            
        } catch (error) {
            console.error('Extraction error:', error);
            status.textContent = `Error: ${error.message}`;
            status.style.color = '#ff6b6b';
            
            // Show fallback manual extraction option
            setTimeout(() => {
                status.innerHTML = `
                    <div style="text-align: left; font-size: 11px;">
                        <strong>Manual Extraction Tips:</strong><br>
                        • Look for "Contact" or "About" pages<br>
                        • Check page footers for business info<br>
                        • Search for email addresses in text<br>
                        • Note: Some pages may block automatic extraction
                    </div>
                `;
            }, 2000);
        } finally {
            extractBtn.disabled = false;
            extractBtn.textContent = '🔍 Extract Contacts';
        }
    }

    displayResults(response) {
        const status = document.getElementById('status');
        const contactsList = document.getElementById('contactsList');
        const exportOptions = document.getElementById('exportOptions');
        
        if (!this.contacts.length) {
            status.textContent = 'No business contacts found on this page.';
            status.style.color = '#ffd93d';
            exportOptions.style.display = 'none';
            return;
        }

        // Display summary
        const summary = response.summary;
        status.innerHTML = `
            <strong>Found ${summary.totalContacts} contacts:</strong><br>
            📧 ${summary.emailsFound} emails • 📞 ${summary.phonesFound} phones<br>
            🏢 ${summary.companiesFound} companies • 📍 ${summary.locationsFound} locations
        `;
        status.style.color = '#4CAF50';

        // Display contacts
        contactsList.innerHTML = '';
        this.contacts.forEach((contact, index) => {
            const contactDiv = document.createElement('div');
            contactDiv.className = 'contact-item';
            
            const parts = [];
            if (contact.name) parts.push(`👤 ${contact.name}`);
            if (contact.email) parts.push(`📧 ${contact.email}`);
            if (contact.phone) parts.push(`📞 ${contact.phone}`);
            if (contact.company) parts.push(`🏢 ${contact.company}`);
            if (contact.location) parts.push(`📍 ${contact.location}`);
            
            contactDiv.innerHTML = parts.join('<br>');
            contactsList.appendChild(contactDiv);
        });

        exportOptions.style.display = 'flex';
    }

    clearResults() {
        this.contacts = [];
        document.getElementById('results').style.display = 'none';
        document.getElementById('contactsList').innerHTML = '';
        document.getElementById('exportOptions').style.display = 'none';
        document.getElementById('status').textContent = 'Ready to extract contacts...';
        document.getElementById('status').style.color = 'white';
    }

    exportData(format) {
        if (!this.contacts.length) {
            alert('No contacts to export');
            return;
        }

        const timestamp = new Date().toISOString().split('T')[0];
        let content, filename, mimeType;

        switch (format) {
            case 'csv':
                content = this.generateCSV();
                filename = `business-contacts-${timestamp}.csv`;
                mimeType = 'text/csv';
                break;
            case 'json':
                content = JSON.stringify(this.contacts, null, 2);
                filename = `business-contacts-${timestamp}.json`;
                mimeType = 'application/json';
                break;
            case 'txt':
                content = this.generateTXT();
                filename = `business-contacts-${timestamp}.txt`;
                mimeType = 'text/plain';
                break;
        }

        this.downloadFile(content, filename, mimeType);
    }

    generateCSV() {
        const headers = ['Name', 'Email', 'Phone', 'Company', 'Location', 'Source', 'Timestamp'];
        const rows = this.contacts.map(contact => [
            contact.name || '',
            contact.email || '',
            contact.phone || '',
            contact.company || '',
            contact.location || '',
            contact.source || '',
            contact.timestamp || ''
        ]);

        const csvContent = [headers, ...rows]
            .map(row => row.map(field => `"${field.replace(/"/g, '""')}"`).join(','))
            .join('\n');

        return csvContent;
    }

    generateTXT() {
        let content = `Business Contacts Export - ${new Date().toLocaleDateString()}\n`;
        content += '='.repeat(50) + '\n\n';

        this.contacts.forEach((contact, index) => {
            content += `Contact ${index + 1}:\n`;
            if (contact.name) content += `Name: ${contact.name}\n`;
            if (contact.email) content += `Email: ${contact.email}\n`;
            if (contact.phone) content += `Phone: ${contact.phone}\n`;
            if (contact.company) content += `Company: ${contact.company}\n`;
            if (contact.location) content += `Location: ${contact.location}\n`;
            if (contact.source) content += `Source: ${contact.source}\n`;
            content += '\n';
        });

        content += `\nTotal Contacts: ${this.contacts.length}\n`;
        content += `Exported: ${new Date().toLocaleString()}\n`;

        return content;
    }

    sendMessageWithTimeout(tabId, message, timeout = 5000) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                reject(new Error('Content script connection timeout'));
            }, timeout);

            chrome.tabs.sendMessage(tabId, message, (response) => {
                clearTimeout(timer);
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                } else {
                    resolve(response);
                }
            });
        });
    }

    downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        
        chrome.downloads.download({
            url: url,
            filename: filename,
            saveAs: true
        }, (downloadId) => {
            if (chrome.runtime.lastError) {
                console.error('Download error:', chrome.runtime.lastError);
                alert('Download failed. Please try again.');
            } else {
                console.log('Download started:', downloadId);
            }
            URL.revokeObjectURL(url);
        });
    }
}

// Initialize UI when popup loads
document.addEventListener('DOMContentLoaded', () => {
    new ContactExtractorUI();
});