// Content script for extracting business contact information
class BusinessContactExtractor {
    constructor() {
        this.extractedContacts = [];
        this.businessKeywords = [
            'company', 'business', 'corp', 'inc', 'llc', 'ltd', 'enterprise',
            'solutions', 'services', 'consulting', 'agency', 'firm', 'group'
        ];
        this.initialized = true;
    }

    // Check if the current site allows scraping
    isScrapingAllowed() {
        const hostname = window.location.hostname;
        
        // Block social media personal profiles
        const blockedSites = [
            'facebook.com/profile.php',
            'instagram.com/p/',
            'twitter.com/i/',
            'linkedin.com/in/',
            'tiktok.com/@'
        ];
        
        return !blockedSites.some(site => window.location.href.includes(site));
    }

    // Extract email addresses with business context validation
    extractEmails() {
        const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
        const text = document.body.innerText || document.body.textContent || '';
        const emails = text.match(emailRegex) || [];
        
        return emails.filter(email => {
            // Filter out common personal/generic emails
            const personalDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com'];
            const domain = email.split('@')[1];
            const localPart = email.split('@')[0];
            
            // Allow business emails from personal domains if they contain business keywords
            if (personalDomains.includes(domain)) {
                return this.businessKeywords.some(keyword => 
                    localPart.toLowerCase().includes(keyword) ||
                    document.body.innerText.toLowerCase().includes(keyword)
                );
            }
            
            return true;
        });
    }

    // Extract phone numbers in various formats
    extractPhones() {
        const phoneRegex = /(?:\+1[-.\s]?)?\(?([0-9]{3})\)?[-.\s]?([0-9]{3})[-.\s]?([0-9]{4})/g;
        const text = document.body.innerText || document.body.textContent || '';
        const phones = [];
        let match;
        
        while ((match = phoneRegex.exec(text)) !== null) {
            const phone = match[0].replace(/\D/g, '');
            if (phone.length === 10 || phone.length === 11) {
                phones.push(match[0]);
            }
        }
        
        return [...new Set(phones)];
    }

    // Extract company names from various sources
    extractCompanyNames() {
        const companies = new Set();
        
        // Check page title
        const title = document.title;
        if (title) {
            companies.add(title.split(' | ')[0].split(' - ')[0]);
        }
        
        // Check meta tags
        const metaTags = document.querySelectorAll('meta[name="description"], meta[property="og:site_name"]');
        metaTags.forEach(tag => {
            if (tag.content) {
                companies.add(tag.content.split(' | ')[0].split(' - ')[0]);
            }
        });
        
        // Check for company indicators in text
        const companyIndicators = ['LLC', 'Inc', 'Corp', 'Ltd', 'Company', 'Co.'];
        const text = document.body.innerText || '';
        
        companyIndicators.forEach(indicator => {
            const regex = new RegExp(`([A-Z][a-zA-Z\\s&]+)\\s+${indicator}`, 'g');
            let match;
            while ((match = regex.exec(text)) !== null) {
                companies.add(match[1].trim() + ' ' + indicator);
            }
        });
        
        return Array.from(companies).slice(0, 3); // Limit to top 3
    }

    // Extract location information
    extractLocations() {
        const locations = new Set();
        
        // Common location patterns
        const locationRegex = /\b([A-Z][a-zA-Z\s]+),\s*([A-Z]{2})\b/g;
        const text = document.body.innerText || '';
        let match;
        
        while ((match = locationRegex.exec(text)) !== null) {
            locations.add(`${match[1]}, ${match[2]}`);
        }
        
        // Check for address patterns
        const addressRegex = /\d+\s+[A-Z][a-zA-Z\s]+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr)/g;
        while ((match = addressRegex.exec(text)) !== null) {
            locations.add(match[0]);
        }
        
        return Array.from(locations).slice(0, 3);
    }

    // Extract contact person names (business context)
    extractContactNames() {
        const names = new Set();
        
        // Look for business title patterns
        const titlePatterns = [
            /(?:CEO|President|Manager|Director|Founder|Owner|Principal)[:,\s]+([A-Z][a-z]+\s+[A-Z][a-z]+)/g,
            /([A-Z][a-z]+\s+[A-Z][a-z]+)[:,\s]+(?:CEO|President|Manager|Director|Founder|Owner|Principal)/g
        ];
        
        const text = document.body.innerText || '';
        
        titlePatterns.forEach(pattern => {
            let match;
            while ((match = pattern.exec(text)) !== null) {
                names.add(match[1]);
            }
        });
        
        return Array.from(names).slice(0, 5);
    }

    // Main extraction method
    extractContacts() {
        if (!this.isScrapingAllowed()) {
            return { error: 'Scraping not allowed on this type of page' };
        }

        const emails = this.extractEmails();
        const phones = this.extractPhones();
        const companies = this.extractCompanyNames();
        const locations = this.extractLocations();
        const names = this.extractContactNames();

        // Combine data into structured contacts
        const maxLength = Math.max(emails.length, phones.length, names.length, 1);
        const contacts = [];

        for (let i = 0; i < maxLength; i++) {
            const contact = {
                name: names[i] || '',
                email: emails[i] || '',
                phone: phones[i] || '',
                company: companies[0] || '',
                location: locations[0] || '',
                source: window.location.href,
                timestamp: new Date().toISOString()
            };
            
            // Only add if at least email or phone exists
            if (contact.email || contact.phone) {
                contacts.push(contact);
            }
        }

        return {
            contacts: contacts,
            summary: {
                totalContacts: contacts.length,
                emailsFound: emails.length,
                phonesFound: phones.length,
                companiesFound: companies.length,
                locationsFound: locations.length
            }
        };
    }
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'extractContacts') {
        try {
            const extractor = new BusinessContactExtractor();
            const result = extractor.extractContacts();
            sendResponse(result);
        } catch (error) {
            sendResponse({ error: error.message });
        }
    }
    return true; // Keep message channel open for async response
});

// Initialize on page load and signal readiness
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeExtractor);
} else {
    initializeExtractor();
}

function initializeExtractor() {
    const extractor = new BusinessContactExtractor();
    console.log('Business Contact Extractor ready');
    
    // Send ready signal to background script
    chrome.runtime.sendMessage({ action: 'contentScriptReady' }).catch(() => {
        // Ignore errors if background script isn't ready
    });
}