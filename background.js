// Background service worker for Business Contact Extractor
class BackgroundService {
    constructor() {
        this.initializeEventListeners();
        this.setupContextMenu();
    }

    initializeEventListeners() {
        // Handle installation
        chrome.runtime.onInstalled.addListener((details) => {
            console.log('Business Contact Extractor installed');
            this.showWelcomeNotification();
        });

        // Handle tab updates to check for business pages
        chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
            if (changeInfo.status === 'complete' && tab.url) {
                this.checkPageType(tab);
            }
        });

        // Handle messages from content script or popup
        chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
            this.handleMessage(request, sender, sendResponse);
        });
    }

    setupContextMenu() {
        chrome.contextMenus.create({
            id: 'extractContacts',
            title: 'Extract Business Contacts',
            contexts: ['page'],
            documentUrlPatterns: ['http://*/*', 'https://*/*']
        });

        chrome.contextMenus.onClicked.addListener((info, tab) => {
            if (info.menuItemId === 'extractContacts') {
                chrome.action.openPopup();
            }
        });
    }

    checkPageType(tab) {
        // Check if page is likely a business page
        const businessIndicators = [
            'contact', 'about', 'team', 'company', 'business',
            'services', 'solutions', 'consulting', 'agency'
        ];

        const isBusinessPage = businessIndicators.some(indicator => 
            tab.url.toLowerCase().includes(indicator) || 
            tab.title.toLowerCase().includes(indicator)
        );

        if (isBusinessPage) {
            this.setBadge(tab.id, '!', '#4CAF50');
        } else {
            this.setBadge(tab.id, '', '');
        }
    }

    setBadge(tabId, text, color) {
        chrome.action.setBadgeText({ text: text, tabId: tabId });
        chrome.action.setBadgeBackgroundColor({ color: color, tabId: tabId });
    }

    showWelcomeNotification() {
        chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icon48.png',
            title: 'Business Contact Extractor',
            message: 'Extension installed! Click the icon to extract business contacts from any page.'
        });
    }

    handleMessage(request, sender, sendResponse) {
        switch (request.action) {
            case 'checkCompliance':
                this.checkCompliance(request.url).then(sendResponse);
                return true; // Async response
            
            case 'logExtraction':
                this.logExtraction(request.data);
                sendResponse({ success: true });
                break;
            
            case 'getRateLimit':
                this.getRateLimit().then(sendResponse);
                return true; // Async response
        }
    }

    async checkCompliance(url) {
        // Check robots.txt compliance
        try {
            const robotsUrl = new URL('/robots.txt', url).href;
            const response = await fetch(robotsUrl);
            const robotsText = await response.text();
            
            // Simple robots.txt parsing
            const isAllowed = !robotsText.includes('Disallow: /') || 
                            robotsText.includes('Allow: /');
            
            return {
                robotsCompliant: isAllowed,
                checkedAt: new Date().toISOString()
            };
        } catch (error) {
            console.log('Could not check robots.txt:', error);
            return {
                robotsCompliant: true, // Default to allowed if can't check
                checkedAt: new Date().toISOString()
            };
        }
    }

    logExtraction(data) {
        // Store extraction log for compliance tracking
        const logEntry = {
            timestamp: new Date().toISOString(),
            url: data.url,
            contactsFound: data.contactsFound,
            method: 'automatic',
            compliant: true
        };

        chrome.storage.local.get(['extractionLog'], (result) => {
            const log = result.extractionLog || [];
            log.push(logEntry);
            
            // Keep only last 100 entries
            if (log.length > 100) {
                log.splice(0, log.length - 100);
            }
            
            chrome.storage.local.set({ extractionLog: log });
        });
    }

    async getRateLimit() {
        // Simple rate limiting - max 50 extractions per hour
        const now = Date.now();
        const oneHour = 60 * 60 * 1000;
        
        return new Promise((resolve) => {
            chrome.storage.local.get(['rateLimitData'], (result) => {
                const data = result.rateLimitData || { count: 0, resetTime: now + oneHour };
                
                if (now > data.resetTime) {
                    data.count = 0;
                    data.resetTime = now + oneHour;
                }
                
                const allowed = data.count < 50;
                
                if (allowed) {
                    data.count++;
                    chrome.storage.local.set({ rateLimitData: data });
                }
                
                resolve({
                    allowed: allowed,
                    remaining: Math.max(0, 50 - data.count),
                    resetTime: data.resetTime
                });
            });
        });
    }
}

// Initialize background service
new BackgroundService();