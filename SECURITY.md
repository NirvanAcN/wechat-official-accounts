# Security Policy

## Responsible Use

This tool interacts with WeChat's public article pages. Users are responsible for:

- **Compliance**: Follow WeChat's Terms of Service and applicable local laws
- **Authorization**: Only access accounts and content you are authorized to use
- **Rate limiting**: Do not scrape excessively or disrupt WeChat services
- **Data handling**: Treat scraped content according to applicable privacy regulations

## Credential Security

- Never commit `.env` files or credentials to version control
- Rotate expired cookies promptly (tokens typically expire every 24–72 hours)
- Do not share tokens or cookies with others
- Use environment variables, not hardcoded values

## Scope Limitations

This tool:
- Only reads publicly available article content
- Does not bypass authentication or access private data
- Does not modify any WeChat accounts or content

## Reporting Vulnerabilities

If you discover a security issue, please use GitHub Security Advisories if enabled for the repository, or contact the maintainers directly. Do not disclose vulnerabilities publicly until a fix is available.
